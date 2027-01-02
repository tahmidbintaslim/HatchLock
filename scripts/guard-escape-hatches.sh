#!/usr/bin/env bash
# PreToolUse hook: blocks Write/Edit calls that would hide an error from
# a type checker, linter or test run. Exit 2 stops the tool call and shows stderr to Claude.
set -uo pipefail

# Only the local MCP adapter requests a status. Permission hooks need silent success.
mode=${1:-}
finish() {
  if [[ "$mode" == --report-status ]]; then printf '%s\n' "$1"; fi
  exit 0
}

PAYLOAD=$(cat)
command -v jq >/dev/null 2>&1 || exit 0

# NotebookEdit sends .notebook_path; Write/Edit send .file_path. Grok Build sends
# the same fields in camelCase under .toolInput.
FILE_PATH=$(jq -r '(.tool_input // .toolInput // {}) as $t | $t.file_path // $t.filePath // $t.notebook_path // $t.notebookPath // empty' <<<"$PAYLOAD")
# shellcheck source=scripts/lang.sh
. "$(dirname "$0")/lang.sh"
LOWER_NAME=$(tr '[:upper:]' '[:lower:]' <<<"${FILE_PATH##*/}")
[[ "$LOWER_NAME" == *.* ]] || finish unsupported
EXT=${LOWER_NAME##*.}
lang_disabled "$(lang_of "$FILE_PATH")" && finish disabled
# Ambient declarations legitimately use `any`.
case "$LOWER_NAME" in
  *.d.ts|*.d.mts|*.d.cts) finish unsupported ;;
esac

# Per-language patterns (POSIX ERE, portable to BSD grep). Keep them aligned with
# mcp/hosted/suppressions.js: both run every case in tests/suppression-cases.json.
S='[[:space:]]*'
END='([^[:alnum:]_]|$)'
# Directives count inside a comment, so a string that names one is not a finding.
JS="((//|/\\*|<!--).*|^$S(\\*$S)?)(@ts-(ignore|expect-error|nocheck)|(eslint|oxlint)-disable|tslint:disable|(biome|svelte|deno-lint)-ignore)"
# Tests switched off or narrowed to one.
JS+="|(^|[^[:alnum:]_\$.])((describe|it|test|suite|context)(\\.[a-z]+)*\\.(skip|only|fixme)(${S}[(\`]|\\.each)|(x(it|describe|test|context)|fdescribe)$S\\()"
# A catch block with nothing in it. A comment inside counts as a reason.
# .catch(() => {}) is left alone: it is the usual way to drop a rejection on purpose.
CATCH="(^|[^[:alnum:]_\$.])catch$S(\\([^)]*\\))?$S\\{$S\\}"
JS+="|$CATCH"
# An assertion that cannot fail.
LIT='(true|false|null|undefined|[0-9]+)'
JS+="|(^|[^[:alnum:]_\$.])(expect\\($S$LIT$S\\)$S\\.((not\\.)?to(Be|Equal|StrictEqual)\\($S$LIT$S\\)|toBeTruthy\\($S\\))|assert(\\.ok)?\\(${S}true$S\\))"
# Match the complete any token in casts. The characters that may follow are listed, so prose such as "as any - other" is not a cast.
TS="$JS|(^|[^[:alnum:]_])as[[:space:]]+(any|never)([[:space:]]+(as|satisfies|instanceof)[[:space:]]|$S([]);,.}!=>?+*%|&]|\\[$S\\]|/[/*]|\$))"
TS+="|(^|[^[:alnum:]_])as[[:space:]]+unknown[[:space:]]+as[[:space:]]"
TS+="|:${S}any(${S}[]);,=|&>[}]|$S\$)|\\)$S:${S}any$S\\{"
TS+="|<${S}any${S}[>,]|,${S}any$S>|<[^(){};>]*,${S}any$S,|=${S}any$S>"
TS+="|(^|[^|])\\|${S}any([^[:alnum:]_\$(.]|\$)|=>${S}any([^[:alnum:]_\$(.]|\$)"
# Direct, single-line type aliases. Require a declaration, not a value assignment.
TS+="|^$S(export[[:space:]]+)?(declare[[:space:]]+)?type[[:space:]]+[A-Za-z_\$][A-Za-z0-9_\$]*$S=${S}any$S([;|&]|\\[$S\\]|/[/*]|\$)"
case "$EXT" in
  js|jsx|mjs|cjs) PATTERN="$JS|@type$S\\{${S}any$S\\}" ;;
  ts|tsx|mts|cts|vue|svelte|astro) PATTERN=$TS ;;
  py|pyi|ipynb)
    PATTERN="#$S((type|pyright|ty|pyrefly):${S}ignore|pyright:.*=$S(false|none)|mypy:$S(ignore|disable)|pyre-(ignore|fixme)|((ruff|flake8):$S)?[Nn][Oo][Qq][Aa]|pylint:$S(disable|skip-file))"
    PATTERN+="|cast\\($S(typing\\.)?Any$S,|@pytest\\.mark\\.(skip|xfail)$END|@unittest\\.skip\\(|pytest\\.skip\\("
    PATTERN+="|(^|[^[:alnum:]_])except([[:space:]][^:]*)?:${S}pass$END|(^|[^[:alnum:]_.])assert[[:space:]]+(True|1)$S([,#]|\$)|assertTrue\\(${S}True$S\\)" ;;
  php)      PATTERN='@(phpstan-ignore|psalm-suppress|phan-suppress)|phpcs:(ignore|disable)|markTestSkipped\('"|$CATCH" ;;
  rs)       PATTERN='#!?\[(cfg_attr\([^]]*)?(allow|expect)\(|#\[ignore' ;;
  go)       PATTERN="//$S(nolint|lint:(file-)?ignore|#nosec)|(^|[^[:alnum:]_.])[tb]\\.Skip(f|Now)?\\(" ;;
  java|kt|kts) PATTERN="@(file:)?Suppress(Warnings|Lint)?$S\\(|//$S(NOSONAR|NOPMD)|CHECKSTYLE:${S}OFF|@(Disabled|Ignore)$END|$CATCH|assertTrue\\(${S}[Tt]rue$S\\)" ;;
  cs)       PATTERN="#${S}pragma[[:space:]]+warning[[:space:]]+disable|#${S}nullable[[:space:]]+disable|\\[.*SuppressMessage\\(|//${S}ReSharper[[:space:]]+disable|[(,]${S}Skip$S=|\\[Ignore|$CATCH" ;;
  swift)    PATTERN='swiftlint:disable|@unchecked[[:space:]]+Sendable|nonisolated\(unsafe\)|XCTSkip\(' ;;
  rb)       PATTERN="#$S(rubocop:$S(disable|todo)|typed:${S}ignore|steep:ignore)|T\\.unsafe\\(|^${S}x(it|describe|context)[[:space:]]" ;;
  sh|bash|zsh) PATTERN="#${S}shellcheck[[:space:]]+disable=" ;;
  dart)     PATTERN="//${S}ignore(_for_file)?:" ;;
  c|cpp|cc|h|hpp) PATTERN="#${S}pragma[[:space:]]+((GCC|clang)[[:space:]]+diagnostic[[:space:]]+ignored|warning$S\\(${S}disable)|/[/*]$S(NOLINT|cppcheck-suppress)" ;;
  ex|exs)   PATTERN="#${S}credo:disable|@dialyzer.*(nowarn|no_)|@(module)?tag[[:space:]]+:skip" ;;
  lua)      PATTERN="---$S@diagnostic[[:space:]]+disable|--${S}luacheck:$S(ignore|push[[:space:]]+ignore)" ;;
  tf|tfvars) PATTERN="(#|//)$S(tflint-ignore|tfsec:ignore|checkov:skip|trivy:ignore)" ;;
  r)        PATTERN="#${S}nolint" ;;
  # Only package.json among JSON files: a script that reports success whatever its command returned.
  json)     [[ "$LOWER_NAME" == package.json ]] || finish unsupported
            PATTERN="\\|\\|$S(true|exit[[:space:]]+0)$END" ;;
  *) finish unsupported ;;
esac

# Write sends .content, Edit sends .new_string, NotebookEdit sends .new_source.
NEW=$(jq -r '(.tool_input // .toolInput // {}) as $t | $t.content // $t.contents // $t.new_string // $t.newString // $t.new_source // $t.newSource // empty' <<<"$PAYLOAD")
# Suppressions already present (Edit's old_string, or the file being overwritten)
# are not new: Claude may keep them while editing nearby code.
# An explicit empty old_string is an insertion. Only fall back to the whole
# file when no edit context was supplied (e.g. a Write).
if ! OLD=$(jq -er '(.tool_input // .toolInput // {}) as $t | $t.old_string // $t.oldString // empty' <<<"$PAYLOAD"); then
  [[ -f "$FILE_PATH" && "$EXT" != ipynb ]] && OLD=$(cat "$FILE_PATH")
fi

# matches <text>: its matching lines as "number:line". grep returns 1 for no
# matches. On errors, leave the hook silent and return no status so the MCP
# adapter reports an incomplete check.
matches() {
  local found number joined
  found=$(grep -En -- "$PATTERN" <<<"$1") || [[ $? -eq 1 ]] || return 1
  # Rules that span two lines: TypeScript lets `any` start the line after `as`,
  # `:`, `<`, `,` or `=`; an empty catch block closes on the next line; Python
  # puts `pass` under `except`. Join the two, check the pair, report the second.
  while IFS=$'\t' read -r number joined; do
    grep -Eq -- "$PATTERN" <<<"$joined" || continue
    found+="${found:+$'\n'}$number:$(sed -n "${number}p" <<<"$1")"
  done < <(awk '
    (/^[[:space:]]*any([^[:alnum:]_$]|$)/ && before ~ /((^|[^[:alnum:]_$])as|[:<,=])[[:space:]]*$/) ||
    (/^[[:space:]]*\}/ && before ~ /catch[[:space:]]*(\([^)]*\))?[[:space:]]*\{[[:space:]]*$/) ||
    (/^[[:space:]]*pass[[:space:]]*$/ && before ~ /(^|[^[:alnum:]_])except([[:space:]][^:]*)?:[[:space:]]*$/) {
      line = $0; sub(/^[[:space:]]+/, "", line); sub(/[[:space:]]+$/, "", before); gsub(/\t/, " ", before)
      print NR - 1 "\t" before "\t" NR "\t" before " " line
    }
    { sub(/\r$/, ""); before = $0 }
  ' <<<"$1" | while IFS=$'\t' read -r _ first number joined; do
      grep -Eq -- "$PATTERN" <<<"$first" || printf '%s\t%s\n' "$number" "$joined"
    done)
  printf '%s' "$found"
}
MATCHES=$(matches "$NEW") || exit 0
if [[ "${HATCHLOCK_ALLOW_INLINE:-1}" != 0 ]]; then
  MATCHES=$(grep -Ev 'hatchlock-allow:[[:space:]]*[^[:space:]]' <<<"$MATCHES") || [[ $? -eq 1 ]] || exit 0
fi
if [[ -n "$MATCHES" && -n "$OLD" ]]; then
  # Each line that already matched can exempt just one occurrence. Keep the new line number.
  OLD_MATCHES=$(matches "$OLD") || exit 0
  REMAINING=$(awk '
    # Ignore the CR in CRLF on both inputs, preserving all other whitespace.
    { sub(/\r$/, ""); line = $0; sub(/^[0-9]+:/, "", line) }
    FILENAME == ARGV[1] { old[line]++; next }
    old[line] > 0 { old[line]--; next }
    { print }
  ' <(printf '%s\n' "$OLD_MATCHES") - <<<"$MATCHES") && MATCHES=$REMAINING
fi
[[ -z "$MATCHES" ]] && finish clear

{
  echo "[HatchLock Guardrail] Blocked: this edit would hide an error in $FILE_PATH:"
  head -n 10 <<<"$MATCHES"
  if [[ "${HATCHLOCK_ALLOW_INLINE:-1}" == 0 ]]; then
    echo "Inline exceptions are disabled. Fix the code or ask the user to review the suppression."
  else
    echo "Fix the code instead. Only add \"hatchlock-allow: <reason>\" on the same line if the user explicitly asked for this suppression or the line is a test that expects a type error; never add it on your own to get past this check."
  fi
} >&2
exit 2
