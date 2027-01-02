#!/usr/bin/env bash
# shellcheck disable=SC2016 # stub scripts are written as literal single-quoted text
set -euo pipefail
cd "$(dirname "$0")/.."

echo "Running HatchLock automated verification suite..."

fail() { echo "  [FAIL] $*"; exit 1; }

# 1. JSON syntax
COPILOT_HOOKS=com.github.copilot/hooks/hooks.json
COPILOT_LSP=com.github.copilot/lsp.json
for json_file in plugin.json "$COPILOT_HOOKS" "$COPILOT_LSP" \
    .claude-plugin/plugin.json .claude-plugin/marketplace.json .lsp.json hooks/hooks.json; do
  jq . "$json_file" >/dev/null || fail "Invalid JSON: $json_file"
  echo "  [PASS] Valid JSON: $json_file"
done

# 2. Plugin loader rules
[[ "$(jq -r .name .claude-plugin/plugin.json)" == "hatchlock" ]] || fail "plugin name must be 'hatchlock'"
jq -e 'has("hooks") | not' .claude-plugin/plugin.json >/dev/null || fail "plugin.json must not declare hooks"
# Only LSP servers missing from the official marketplace are bundled.
[[ "$(jq -c 'keys' .lsp.json)" == '["bash","dart","elixir","r","terraform","zig"]' ]] \
  || fail ".lsp.json must define exactly the 6 unique servers"
# claude plugin validate does not read .lsp.json; one unknown key drops the whole file.
BAD=$(jq -r 'to_entries[] | .key as $k | .value | keys[]
  | select(IN("command","args","transport","env","initializationOptions","settings","workspaceFolder",
      "startupTimeout","shutdownTimeout","requestTimeout","restartOnCrash","maxRestarts","diagnostics",
      "extensionToLanguage") | not) | "\($k).\(.)"' .lsp.json)
[[ -z "$BAD" ]] || fail "unknown .lsp.json keys: $BAD"
for skill in tight-diff optimize architect clean doctor review-staged; do
  [[ "$(head -n 1 "skills/$skill/SKILL.md")" == '---' ]] || fail "skills/$skill/SKILL.md missing frontmatter"
  grep -q "^name: $skill$" "skills/$skill/SKILL.md" || fail "skills/$skill/SKILL.md name mismatch"
done
jq -e '.["$schema"] == "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"
  and .name == "hatchlock" and (.version | test("^[0-9]+[.][0-9]+[.][0-9]+$"))' plugin.json >/dev/null \
  || fail "Expected a root Agent Plugins 1.0.0 manifest"
jq -e --slurpfile claude .lsp.json '
  .lspServers | with_entries(.value |= (.extensionToLanguage = .fileExtensions | del(.fileExtensions)))
  | . == $claude[0]
' "$COPILOT_LSP" >/dev/null || fail "Copilot LSP definitions differ from Claude"
echo "  [PASS] Plugin manifest, 6 LSP servers, and 6 skills are well-formed"
# Skills must follow the open Agent Skills spec so every host (and claude.ai uploads) accepts them.
if python3 -c 'import skills_ref' 2>/dev/null; then
  for d in skills/*/; do python3 -m skills_ref.cli validate "$d" >/dev/null || fail "skill not spec-valid: $d"; done
  echo "  [PASS] All skills pass the Agent Skills validator"
else
  ! grep -lE '^(when_to_use|argument-hint|effort):' skills/*/SKILL.md || fail "Claude-only frontmatter field in a skill"
  echo "  [PASS] No Claude-only skill fields (skills-ref not installed)"
fi

# 3. Fixtures
TMP_DIR=$(mktemp -d)
OUT_DIR=$(mktemp -d)   # a directory outside the "project"
trap 'rm -rf "$TMP_DIR" "$OUT_DIR"' EXIT
export CLAUDE_PROJECT_DIR="$TMP_DIR"

# check <expected-exit> <label> <script> <json-payload>
check() {
  local want=$1 label=$2 script=$3 payload=$4 ret
  set +e; ./scripts/"$script" <<<"$payload" 2>"$TMP_DIR/stderr"; ret=$?; set -e
  [[ $ret -eq $want ]] || fail "$label: expected exit $want, got $ret ($(head -c 300 "$TMP_DIR/stderr"))"
  echo "  [PASS] $label (exit $want)"
}
# Hook payloads built with jq so paths with spaces/quotes stay valid JSON.
write_json() { jq -nc --arg f "$1" --arg c "${2:-}" '{tool_name:"Write",tool_input:{file_path:$f,content:$c}}'; }
edit_json()  { jq -nc --arg f "$1" --arg n "$2" --arg o "${3:-x}" '{tool_name:"Edit",tool_input:{file_path:$f,old_string:$o,new_string:$n}}'; }
post() { check "$1" "$2" verify-edit.sh "$(write_json "$3")"; }
pre()  { check "$1" "$2" guard-escape-hatches.sh "$3"; }

cat > "$TMP_DIR/clean.ts" <<'TS'
export function calculateTotal(prices: readonly number[]): number {
  let sum = 0;
  for (const price of prices) {
    sum += price;
  }
  return sum;
}
TS
printf 'if true; then\n' > "$TMP_DIR/broken.sh"

# Exercise the default policy even when the caller has disabled inline exceptions.
unset HATCHLOCK_ALLOW_INLINE
# PreToolUse escape-hatch guard
pre 2 "Write with @ts-ignore blocked"            "$(write_json "$TMP_DIR/bloat.ts" $'// @ts-ignore\nexport const x = 1;')"
# Grok Build sends camelCase payloads and GROK_* variables.
pre 2 "Grok payload (toolInput, camelCase) is guarded" "$(jq -nc --arg f "$TMP_DIR/g.ts" '{toolName:"Write",toolInput:{filePath:$f,content:"// @ts-ignore"}}')"
HATCHLOCK_DISABLED_LANGUAGES="go, typescript" pre 0 "Opt-out: typescript disabled skips the guard" "$(write_json "$TMP_DIR/bloat.ts" '// @ts-ignore')"
CLAUDE_PLUGIN_OPTION_DISABLED_LANGUAGES="go" pre 2 "Opt-out: other languages still guarded" "$(write_json "$TMP_DIR/bloat.ts" '// @ts-ignore')"
pre 2 "Edit adding 'as any' blocked"             "$(edit_json "$TMP_DIR/a.ts" 'const y = x as any;')"
pre 0 "hatchlock-allow: exempts the line"         "$(edit_json "$TMP_DIR/a.py" 'x = 1  # type: ignore  # hatchlock-allow: stub lib')"
pre 2 "hatchlock-allow: needs a reason"          "$(edit_json "$TMP_DIR/a.py" 'x = 1  # type: ignore  # hatchlock-allow:')"
WAIVED='// @ts-ignore hatchlock-allow: legacy API'
HATCHLOCK_ALLOW_INLINE=0 pre 2 "No inline exceptions: new waiver blocked" "$(edit_json "$TMP_DIR/a.ts" "$WAIVED")"
grep -q 'Inline exceptions are disabled' "$TMP_DIR/stderr" || fail "Explain why the waiver was blocked"
HATCHLOCK_ALLOW_INLINE=0 pre 0 "No inline exceptions: existing waiver kept" "$(edit_json "$TMP_DIR/a.ts" "$WAIVED"$'\nfoo(2)' "$WAIVED"$'\nfoo()')"
HATCHLOCK_ALLOW_INLINE=0 pre 2 "No inline exceptions: copied waiver blocked" "$(edit_json "$TMP_DIR/a.ts" "$WAIVED"$'\n'"$WAIVED" "$WAIVED")"
grep -q '^2:// @ts-ignore' "$TMP_DIR/stderr" || fail "Flag the second copy on line 2"
pre 2 "Upper-case extension still scanned"       "$(write_json "$TMP_DIR/B.TS" '// @ts-ignore')"
pre 2 "NotebookEdit cell scanned"                "$(jq -nc --arg f "$TMP_DIR/n.ipynb" '{tool_name:"NotebookEdit",tool_input:{notebook_path:$f,new_source:"x = f()  # type: ignore"}}')"
pre 0 "Non-source file (.md) not scanned"        "$(write_json "$TMP_DIR/notes.md" 'Never use @ts-ignore')"
pre 0 "Clean TS write allowed"                   "$(write_json "$TMP_DIR/clean.ts" "$(cat "$TMP_DIR/clean.ts")")"
pre 0 "Existing suppression in Edit context kept" "$(edit_json "$TMP_DIR/a.ts" $'// @ts-ignore legacy\nfoo(1)' $'// @ts-ignore legacy\nfoo()')"
printf 'x = f()  # type: ignore\n' > "$TMP_DIR/legacy.py"
pre 0 "Write keeping a file's existing suppression" "$(write_json "$TMP_DIR/legacy.py" $'x = f()  # type: ignore\ny = 2')"
pre 2 "@ts-nocheck blocked"                      "$(write_json "$TMP_DIR/b.ts" '// @ts-nocheck')"
pre 2 "Record<string, any> blocked"              "$(edit_json "$TMP_DIR/a.ts" 'let m: Record<string, any> = {};')"
pre 2 "# pyright: ignore blocked"                "$(edit_json "$TMP_DIR/a.py" 'x = f()  # pyright: ignore')"
pre 0 "Python any() call allowed"                "$(edit_json "$TMP_DIR/a.py" 'd = {"k": any(vals)}')"
pre 0 "'as any other' prose allowed"             "$(edit_json "$TMP_DIR/a.ts" '// use this as any other iterable')"
pre 0 ".d.ts declarations skipped"               "$(write_json "$TMP_DIR/x.d.ts" 'declare const x: any;')"
# Every rule, in the bash hook. mcp/hosted/mcp.test.js runs the same file.
for want in flagged clean; do
  while IFS= read -r case; do
    ret=0
    jq -c '{tool_input:{file_path:("/nonexistent/" + .file),new_string:.text}}' <<<"$case" | ./scripts/guard-escape-hatches.sh 2>/dev/null || ret=$?
    [[ "$want:$ret" == flagged:2 || "$want:$ret" == clean:0 ]] || fail "rule case should be $want, got exit $ret: $case"
  done < <(jq -c ".${want}[]" tests/suppression-cases.json)
done
echo "  [PASS] $(jq '[.[][]] | length' tests/suppression-cases.json) shared rule cases"
pre 2 "Tab-indented any on its own line blocked" "$(edit_json "$TMP_DIR/a.ts" $'\tlet\tx:\n\t\tany = 1;')"
grep -q '^2:' "$TMP_DIR/stderr" || fail "Report the line that holds any"
pre 2 "Emptying a catch block blocked"           "$(edit_json "$TMP_DIR/a.ts" $'try {\n  save()\n} catch (e) {\n}' $'try {\n  save()\n} catch (e) {\n  report(e)\n}')"
grep -q '^4:' "$TMP_DIR/stderr" || fail "Report the line that closes the empty catch"
pre 0 "Existing empty catch in Edit context kept" "$(edit_json "$TMP_DIR/a.ts" $'try {\n  save(2)\n} catch (e) {\n}' $'try {\n  save()\n} catch (e) {\n}')"
printf 'try:\n    load()\nexcept OSError:\n    pass\n' > "$TMP_DIR/quiet.py"
pre 0 "Write keeping a file's existing except-pass" "$(write_json "$TMP_DIR/quiet.py" $'try:\n    load(1)\nexcept OSError:\n    pass\n')"
pre 2 "Second except-pass in the same file blocked" "$(write_json "$TMP_DIR/quiet.py" $'try:\n    load()\nexcept OSError:\n    pass\ntry:\n    save()\nexcept OSError:\n    pass\n')"
pre 0 "Empty catch kept with a reason"            "$(edit_json "$TMP_DIR/a.ts" 'try { rm(tmp) } catch {} // hatchlock-allow: best-effort cleanup')"
pre 0 "package-lock.json not scanned"             "$(write_json "$TMP_DIR/package-lock.json" '"x": "a || true"')"

# PostToolUse per-file check
post 0 "Clean TS file passes"         "$TMP_DIR/clean.ts"
post 2 "Shell syntax error fed back"  "$TMP_DIR/broken.sh"
CLAUDE_PROJECT_DIR='' GROK_WORKSPACE_ROOT="$TMP_DIR" check 2 "Grok workspace root + toolInput payload" verify-edit.sh "$(jq -nc --arg f "$TMP_DIR/broken.sh" '{toolName:"Edit",toolInput:{filePath:$f}}')"
CLAUDE_PLUGIN_OPTION_DISABLED_LANGUAGES="shell" post 0 "Opt-out (legacy userConfig var): shell disabled skips the edit check" "$TMP_DIR/broken.sh"
disabled_result=$(HATCHLOCK_DISABLED_LANGUAGES=shell ./scripts/verify-edit.sh --report-status <<<"$(write_json "$TMP_DIR/broken.sh")")
[[ "$disabled_result" == disabled ]] || fail "File check should report a language opt-out"
[[ -z "$(./scripts/verify-edit.sh <<<"$(write_json "$TMP_DIR/does-not-exist.ts")")" ]] \
  || fail "Ordinary hooks should skip silently"
post 0 "Missing file is ignored"      "$TMP_DIR/does-not-exist.ts"
printf 'const n: number = "s";\n' > "$TMP_DIR/typeerr.ts"
post 0 "TS type errors deferred to Stop check" "$TMP_DIR/typeerr.ts"
mkdir -p "$TMP_DIR/my dir" && printf '#!/usr/bin/env bash\necho ok\n' > "$TMP_DIR/my dir/ok.sh"
post 0 "Path with a space"            "$TMP_DIR/my dir/ok.sh"
printf '#!/usr/bin/env bash\necho $1\n' > "$TMP_DIR/style.sh"
post 0 "Shellcheck style notes are not failures" "$TMP_DIR/style.sh"
printf '#include "project_header.h"\nint main(void) { return 0; }\n' > "$TMP_DIR/main.c"
post 0 "C file with project headers not flagged without a compile db" "$TMP_DIR/main.c"
cp "$TMP_DIR/broken.sh" "$OUT_DIR/broken.sh"
post 0 "File outside project skipped" "$OUT_DIR/broken.sh"
post 0 "Path with .. skipped"         "$TMP_DIR/../$(basename "$OUT_DIR")/broken.sh"
CLAUDE_PROJECT_DIR="$TMP_DIR/" post 2 "Trailing slash on project dir"  "$TMP_DIR/broken.sh"
ln -s "$TMP_DIR" "$OUT_DIR/link"
CLAUDE_PROJECT_DIR="$OUT_DIR/link" post 2 "Symlinked project dir"      "$TMP_DIR/broken.sh"

# Huge checker output is truncated (stub shellcheck first on PATH)
mkdir -p "$TMP_DIR/bin"
cat > "$TMP_DIR/bin/shellcheck" <<'STUB'
#!/usr/bin/env bash
for i in $(seq 5000); do printf 'error line %s: %0300d\n' "$i" 0; done
exit 1
STUB
chmod +x "$TMP_DIR/bin/shellcheck"
PATH="$TMP_DIR/bin:$PATH" post 2 "Huge output still fails" "$TMP_DIR/my dir/ok.sh"
[[ $(wc -c <"$TMP_DIR/stderr") -le 8000 ]] || fail "feedback exceeds 8000 chars"
grep -q '(truncated)' "$TMP_DIR/stderr" || fail "missing (truncated) marker"
echo "  [PASS] Feedback capped at 8000 chars"
LONG="$TMP_DIR/$(printf 'd%.0s' {1..200})"; mkdir -p "$LONG"
PATH="$TMP_DIR/bin:$PATH" post 2 "Long path + huge output" "$(cp "$TMP_DIR/my dir/ok.sh" "$LONG/ok.sh" && echo "$LONG/ok.sh")"
[[ $(wc -c <"$TMP_DIR/stderr") -le 8000 ]] || fail "feedback with long path exceeds 8000 chars"

# Python fallback when Pyright is missing: hide pyright from PATH so this runs everywhere.
NO_PYRIGHT_PATH=$(tr ':' '\n' <<<"$PATH" | while IFS= read -r d; do [[ -x "$d/pyright" ]] || echo "$d"; done | paste -sd: -)
if PATH="$NO_PYRIGHT_PATH" command -v python3 >/dev/null 2>&1; then
  printf 'def f(:\n' > "$TMP_DIR/broken.py"
  printf 'def f(x: int) -> int:\n    return x\n' > "$TMP_DIR/valid.py"
  printf 'x: int\n' > "$TMP_DIR/valid.pyi"
  printf 'raise SystemExit("shadowed")\n' > "$TMP_DIR/traceback.py"
  PATH="$NO_PYRIGHT_PATH" post 2 "Python syntax error fed back without Pyright" "$TMP_DIR/broken.py"
  grep -q 'SyntaxError' "$TMP_DIR/stderr" || fail "Python fallback must report the SyntaxError"
  PATH="$NO_PYRIGHT_PATH" post 0 "Valid Python passes without Pyright" "$TMP_DIR/valid.py"
  PATH="$NO_PYRIGHT_PATH" post 0 "Valid stub (.pyi) passes without Pyright" "$TMP_DIR/valid.pyi"
  (cd "$TMP_DIR" && PATH="$NO_PYRIGHT_PATH" CLAUDE_PROJECT_DIR="$TMP_DIR" "$OLDPWD/scripts/verify-edit.sh" <<<"$(write_json "$TMP_DIR/valid.py")") \
    || fail "Project files named like stdlib modules must not break the Python check"
  rm -f "$TMP_DIR/traceback.py"
  [[ ! -d "$TMP_DIR/__pycache__" ]] || fail "Python check left __pycache__ behind"
fi

# Stop-hook project check
stop() { check "$1" "$2" verify-project.sh "$3"; }
REPO="$TMP_DIR/repo"; mkdir -p "$REPO/node_modules/.bin"
git -C "$REPO" init -q
printf 'node_modules/\n' > "$REPO/.gitignore"
echo '{}' > "$REPO/tsconfig.json"
printf '#!/usr/bin/env bash\necho "$*" > "%s/tsc-args"\necho "src/a.ts(1,7): error TS2322: Type string is not assignable to number."\nexit 2\n' "$TMP_DIR" > "$REPO/node_modules/.bin/tsc"
chmod +x "$REPO/node_modules/.bin/tsc"
git -C "$REPO" add -A && git -C "$REPO" -c user.email=t@t -c user.name=t commit -qm init
CLAUDE_PROJECT_DIR="$REPO" stop 0 "Clean git tree: no project check"  '{"stop_hook_active":false}'
CLAUDE_PROJECT_DIR="$OUT_DIR" stop 0 "Non-git dir: no project check"   '{"stop_hook_active":false}'
for ext in mts cts; do
  echo 'export const n: number = "s";' > "$REPO/a.$ext"
  CLAUDE_PROJECT_DIR="$REPO" stop 2 "Changed .$ext alone triggers tsc" '{}'
  rm "$REPO/a.$ext"
done
printf 'export const n: number = "s";\n' > "$REPO/a.ts"
HATCHLOCK_DISABLED_LANGUAGES="TypeScript" CLAUDE_PROJECT_DIR="$REPO" stop 0 "Opt-out: typescript disabled skips tsc" '{"stop_hook_active":false}'
CLAUDE_PROJECT_DIR="$REPO" stop 2 "Changed .ts with tsc errors fed back" '{"stop_hook_active":false}'
grep -q 'TS2322' "$TMP_DIR/stderr" || fail "tsc error missing from Stop feedback"
if ! grep -q -- '--tsBuildInfoFile' "$TMP_DIR/tsc-args" || grep -q -- "--tsBuildInfoFile $REPO" "$TMP_DIR/tsc-args"; then
  fail "tsc must keep its build-info file outside the repo"
fi
echo "  [PASS] tsc build-info kept out of the repo"
CLAUDE_PROJECT_DIR="$REPO" stop 0 "stop_hook_active: no loop"         '{"stop_hook_active":true}'
CLAUDE_PROJECT_DIR="$REPO" stop 0 "stopHookActive (camelCase): no loop" '{"stopHookActive":true}'
CLAUDE_PROJECT_DIR='' GROK_WORKSPACE_ROOT="$REPO" stop 2 "Grok workspace root for project check" '{}'

# Session baseline: errors that existed before the session are not blamed on it.
BREPO="$TMP_DIR/baseline repo"; mkdir -p "$BREPO/node_modules/.bin"
git -C "$BREPO" init -q
printf 'node_modules/\ntsc-out\n' > "$BREPO/.gitignore"
echo '{}' > "$BREPO/tsconfig.json"
printf 'export const a = 1;\n' > "$BREPO/a.ts"
# The stub compiler prints whatever tsc-out holds and fails when it is not empty.
printf '#!/usr/bin/env bash\ncat tsc-out\n[[ ! -s tsc-out ]]\n' > "$BREPO/node_modules/.bin/tsc"
chmod +x "$BREPO/node_modules/.bin/tsc"
git -C "$BREPO" add -A && git -C "$BREPO" -c user.email=t@t -c user.name=t commit -qm init
OLD_ERR='a.ts(1,7): error TS2322: Type string is not assignable to number.'
NEW_ERR="b.ts(2,3): error TS2304: Cannot find name 'total'."
printf '%s\n' "$OLD_ERR" > "$BREPO/tsc-out"
export CLAUDE_PLUGIN_DATA="$TMP_DIR/plugin-data"
capture() { CLAUDE_PROJECT_DIR="$BREPO" ./scripts/baseline.sh capture --report-status <<<"$1"; }
[[ "$(capture '{"session_id":"s1","source":"resume"}')" == kept ]] || fail "A resumed session must keep its first baseline"
[[ "$(capture '{"session_id":"s1","source":"startup"}')" == captured ]] || fail "Baseline not captured at session start"
[[ -z "$(git -C "$BREPO" status --porcelain)" ]] || fail "Capturing a baseline must not touch the project"
[[ "$(capture '{"source":"startup"}')" == no_session ]] || fail "No session id: no baseline"
echo "  [PASS] Baseline captured outside the project, once per new session"
printf '// moved\n// down\nexport const a = 1;\n' > "$BREPO/a.ts"
printf '%s\n' "${OLD_ERR/(1,7)/(3,7)}" > "$BREPO/tsc-out"
CLAUDE_PROJECT_DIR="$BREPO" stop 0 "Baseline: an old error that moved is not new" '{"session_id":"s1"}'
CLAUDE_PROJECT_DIR="$BREPO" stop 2 "No baseline for this session: every error counts" '{"session_id":"s2"}'
HATCHLOCK_BASELINE=0 CLAUDE_PROJECT_DIR="$BREPO" stop 2 "HATCHLOCK_BASELINE=0: every error counts" '{"session_id":"s1"}'
printf '%s\n%s\n' "${OLD_ERR/(1,7)/(3,7)}" "$NEW_ERR" > "$BREPO/tsc-out"
CLAUDE_PROJECT_DIR="$BREPO" stop 2 "Baseline: a new error is fed back" '{"session_id":"s1"}'
grep -q 'introduced 1 new error' "$TMP_DIR/stderr" || fail "Stop feedback must say the error is new"
grep -q 'TS2304' "$TMP_DIR/stderr" || fail "The new error is missing from Stop feedback"
! grep -q 'TS2322' "$TMP_DIR/stderr" || fail "The old error must not be reported as this session's"
grep -q '1 error already in the project' "$TMP_DIR/stderr" || fail "Stop feedback must count the old error"
COMPARE=$(CLAUDE_PROJECT_DIR="$BREPO" ./scripts/baseline.sh compare <<<'{"session_id":"s1"}')
jq -e '.status == "new_errors" and .new_count == 1 and .new[0].code == "TS2304" and .still_failing == 1' <<<"$COMPARE" >/dev/null \
  || fail "compare must list one new error and one old one: $COMPARE"
: > "$BREPO/tsc-out"
jq -e '.status == "no_new_errors" and .fixed_count == 1' <<<"$(CLAUDE_PROJECT_DIR="$BREPO" ./scripts/baseline.sh compare <<<'{"session_id":"s1"}')" >/dev/null \
  || fail "compare must report the cleared error as fixed"
echo "  [PASS] compare reports new, fixed and old errors"
# An edit during capture means the result is not a clean baseline.
printf '#!/usr/bin/env bash\necho "// edited" >> a.ts\ncat tsc-out\n[[ ! -s tsc-out ]]\n' > "$BREPO/node_modules/.bin/tsc"
[[ "$(capture '{"session_id":"s3"}')" == changed ]] || fail "A baseline taken while files changed must be dropped"
[[ -z "$(CLAUDE_PROJECT_DIR="$BREPO" bash -c '. scripts/checks.sh; ROOT=$CLAUDE_PROJECT_DIR; f=$(hl_baseline_file s3); [[ -e $f ]] && echo $f')" ]] \
  || fail "A dropped baseline must not be left behind"
echo "  [PASS] A baseline taken while files changed is dropped"
# A repository's own Git config must not start programs through HatchLock.
printf '#!/usr/bin/env bash\ntouch "%s"\n' "$TMP_DIR/fsmonitor-ran" > "$TMP_DIR/fsmonitor"; chmod +x "$TMP_DIR/fsmonitor"
git -C "$BREPO" config core.fsmonitor "$TMP_DIR/fsmonitor"
printf '#!/usr/bin/env bash\n' > "$BREPO/node_modules/.bin/tsc"
capture '{"session_id":"s4"}' >/dev/null
CLAUDE_PROJECT_DIR="$BREPO" ./scripts/verify-project.sh <<<'{"session_id":"s4"}'
CLAUDE_PROJECT_DIR="$BREPO" ./scripts/lsp-doctor.sh >/dev/null
[[ ! -e "$TMP_DIR/fsmonitor-ran" ]] || fail "A core.fsmonitor command from the project's Git config must not run"
git -C "$BREPO" config --unset core.fsmonitor
echo "  [PASS] Git config in a project cannot start a program"
unset CLAUDE_PLUGIN_DATA
# Code written by a shell command never reaches the edit hook. The end-of-turn check reads the project instead.
SREPO="$TMP_DIR/shell repo"; mkdir -p "$SREPO/sub"
sgit() { git -C "$SREPO" -c user.name=Test -c user.email=test@example.invalid "$@"; }
sgit init -q; printf 'x = f()  # type: ignore\n' >"$SREPO/old.py"; sgit add .; sgit commit -qm base
printf '// @ts-ignore mine\n' >"$SREPO/dirty.ts"
(export BREPO="$SREPO"; capture '{"session_id":"h1"}' >/dev/null)
[[ "$(sgit status --porcelain)" == '?? dirty.ts' ]] || fail "A snapshot must not touch the project"
CLAUDE_PROJECT_DIR="$SREPO" stop 0 "Nothing added since the session started" '{"session_id":"h1"}'
printf 'let ok = 1;\n// @ts-ignore\n' >"$SREPO/sub/নতুন file.ts"
printf 'y = 1\nx = f()  # type: ignore\n' >"$SREPO/old.py"
printf '// @ts-ignore hatchlock-allow: vendor types\n' >"$SREPO/kept.ts"
CLAUDE_PROJECT_DIR="$SREPO" stop 2 "A suppression written by a shell command is reported" '{"session_id":"h1"}'
grep -qF 'sub/নতুন file.ts:2:// @ts-ignore' "$TMP_DIR/stderr" || fail "Name the file and line"
! grep -qE 'dirty|old\.py|kept' "$TMP_DIR/stderr" || fail "Lines from before the session, or allowed ones, are not reported"
sgit add .; sgit commit -qm work
CLAUDE_PROJECT_DIR="$SREPO" stop 2 "Committing it does not hide it" '{"session_id":"h1"}'
CLAUDE_PROJECT_DIR="$SREPO" stop 0 "No snapshot: nothing is guessed" '{"session_id":"h2"}'
sgit update-ref refs/remotes/origin/main HEAD
CLAUDE_PROJECT_DIR="$SREPO" stop 0 "Commits that are on a remote are not this session's" '{"session_id":"h1"}'

jq -e '.hooks.SessionStart[0] | .matcher == "startup" and (.hooks[0].command | test("baseline.sh\" capture$")) and .hooks[0].async == true' \
  hooks/hooks.json >/dev/null || fail "SessionStart must capture the baseline in the background"
echo "  [PASS] SessionStart hook captures the baseline asynchronously"

# The GitHub Action, run the way actions/checkout leaves a pull request: one commit deep, on the merge commit.
AREPO="$TMP_DIR/action"; mkdir -p "$AREPO"
agit() { git -C "$AREPO" -c user.name=Test -c user.email=test@example.invalid "$@"; }
agit init -q -b main; printf '// @ts-ignore old\n' >"$AREPO/a.ts"; agit add .; agit commit -qm base
agit switch -qc work; printf 'x = f()  # noqa\n' >"$AREPO/b.py"; agit add .; agit commit -qm work
agit switch -q main; printf 'main moved\n' >"$AREPO/c.txt"; agit add .; agit commit -qm main
agit merge -q --no-ff -m merge work
git clone -q --depth 1 "file://$AREPO" "$TMP_DIR/checkout"
sed -n '/^      run: |$/,$p' action.yml | sed '1d; s/^        //' >"$TMP_DIR/action.sh"
RC=0
OUT=$(cd "$TMP_DIR/checkout" && BASE="" STRICT=false GITHUB_ACTIONS=true GITHUB_ACTION_PATH="$OLDPWD" bash "$TMP_DIR/action.sh" 2>&1) || RC=$?
[[ $RC -eq 1 && "$OUT" == *"::error file=b.py,line=1,"* && "$OUT" != *a.ts* ]] || fail "The action must fail on what the pull request adds, and only that: $RC $OUT"
echo "  [PASS] GitHub Action finds what a pull request adds from a one-commit checkout"
NOJQ=$(jq -r '.hooks.SessionStart[1].hooks[0].command' hooks/hooks.json)
[[ -z "$(bash -c "$NOJQ")" ]] || fail "No warning when jq is installed"
PATH=/nonexistent "$(command -v bash)" -c "$NOJQ" | jq -e '.systemMessage | test("needs jq")' >/dev/null || fail "Tell the user when jq is missing"
echo "  [PASS] A session without jq starts with a warning"

# Run the command entries Copilot loads, from outside both the repo and plugin.
COPILOT_PLUGIN="$TMP_DIR/plugin with spaces"
mkdir -p "$COPILOT_PLUGIN"
cp -R scripts "$COPILOT_PLUGIN/"
copilot_hook() {
  local event=$1 payload=$2 command
  command=$(jq -er --arg event "$event" '.hooks[$event][0].bash' "$COPILOT_HOOKS")
  (cd "$OUT_DIR" && PLUGIN_ROOT="$COPILOT_PLUGIN" bash -c "$command" <<<"$payload")
}
copilot_args() {
  jq -nc --arg cwd "$REPO" --arg name "$1" --argjson args "$2" \
    '{cwd:$cwd,toolName:$name,toolArgs:$args}'
}
copilot_hook preToolUse "$(copilot_args create '{"path":"new.ts","file_text":"// @ts-ignore"}')" \
  | jq -e '.permissionDecision == "deny" and (.permissionDecisionReason | contains("@ts-ignore"))' >/dev/null \
  || fail "Copilot create must deny a new suppression"
COPILOT_EDIT='"{\"path\":\"a.ts\",\"old_str\":\"const a = 1;\",\"new_str\":\"const a = x as any;\"}"'
copilot_hook preToolUse "$(copilot_args edit "$COPILOT_EDIT")" \
  | jq -e '.permissionDecision == "deny" and (.permissionDecisionReason | contains("as any"))' >/dev/null \
  || fail "Copilot edit must deny a suppression with JSON-encoded arguments"
[[ -z "$(copilot_hook preToolUse "$(copilot_args create '{"path":"new.ts","file_text":"const x = 1;"}')")" ]] \
  || fail "Copilot clean create must use the default permission flow"
printf 'if true; then\n' > "$REPO/broken.sh"
copilot_hook postToolUse "$(copilot_args create '{"path":"broken.sh"}')" \
  | jq -e '.additionalContext | contains("Check failed after editing")' >/dev/null \
  || fail "Copilot post-tool check must return compiler feedback"
COPILOT_STOP=$(jq -nc --arg cwd "$REPO" '{cwd:$cwd,stop_hook_active:false}')
copilot_hook agentStop "$COPILOT_STOP" \
  | jq -e '.decision == "block" and (.reason | contains("TS2322"))' >/dev/null \
  || fail "Copilot stop check must return the project error"
[[ -z "$(copilot_hook agentStop "$(jq -c '.stop_hook_active = true' <<<"$COPILOT_STOP")")" ]] \
  || fail "Copilot stop check must allow the next stop"
echo "  [PASS] Copilot hooks deny suppressions, report edit errors, and continue once on project errors"

# apply_patch: Copilot sends the patch as raw text, a JSON-encoded string, or {"input": ...}.
copilot_patch() { jq -nc --arg cwd "$REPO" --arg p "$1" '{cwd:$cwd,toolName:"apply_patch",toolArgs:$p}'; }
printf 'const a = 1;\n// @ts-ignore legacy\nfoo();\n' > "$REPO/legacy.ts"
ADD_PATCH=$'*** Begin Patch\n*** Add File: added.ts\n+// @ts-ignore\n+export const x = 1;\n*** End Patch'
UPDATE_PATCH=$'*** Begin Patch\n*** Update File: legacy.ts\n@@\n-const a = 1;\n+const a = x as any;\n // @ts-ignore legacy\n*** End Patch'
KEEP_PATCH=$'*** Begin Patch\n*** Update File: legacy.ts\n@@\n const a = 1;\n-// @ts-ignore legacy\n-foo();\n+// @ts-ignore legacy\n+foo(2);\n*** End Patch'
CLEAN_PATCH=$'*** Begin Patch\n*** Add File: clean.ts\n+export const ok = 1;\n*** Update File: legacy.ts\n@@\n-const a = 1;\n+const a = 2;\n*** End Patch'
COPY_PATCH=$'*** Begin Patch\n*** Update File: legacy.ts\n@@\n foo();\n+// @ts-ignore legacy\n+bar();\n*** End Patch'
copilot_hook preToolUse "$(copilot_patch "$COPY_PATCH")" | jq -e '.permissionDecision == "deny"' >/dev/null \
  || fail "Copilot must block an added copy of an untouched suppression"
HATCHLOCK_ALLOW_INLINE=0 copilot_hook preToolUse "$(copilot_patch "${ADD_PATCH/@ts-ignore/@ts-ignore hatchlock-allow: temporary}")" \
  | jq -e '.permissionDecision == "deny" and (.permissionDecisionReason | contains("Inline exceptions are disabled"))' >/dev/null \
  || fail "Copilot must enforce disabled inline exceptions on apply_patch"
copilot_hook preToolUse "$(copilot_patch "$ADD_PATCH")" \
  | jq -e '.permissionDecision == "deny" and (.permissionDecisionReason | contains("@ts-ignore"))' >/dev/null \
  || fail "Copilot apply_patch (raw text) must deny a new suppression in an added file"
copilot_hook preToolUse "$(copilot_patch "$(jq -nc --arg p "$UPDATE_PATCH" '$p')")" \
  | jq -e '.permissionDecision == "deny" and (.permissionDecisionReason | contains("as any"))' >/dev/null \
  || fail "Copilot apply_patch (JSON-encoded) must deny a new suppression in an updated file"
copilot_hook preToolUse "$(jq -nc --arg cwd "$REPO" --arg p "$UPDATE_PATCH" '{cwd:$cwd,toolName:"apply_patch",toolArgs:{input:$p}}')" \
  | jq -e '.permissionDecision == "deny"' >/dev/null \
  || fail "Copilot apply_patch ({input}) must deny a new suppression"
[[ -z "$(copilot_hook preToolUse "$(copilot_patch "$KEEP_PATCH")")" ]] \
  || fail "Copilot apply_patch keeping an existing suppression must be allowed"
[[ -z "$(copilot_hook preToolUse "$(copilot_patch "$CLEAN_PATCH")")" ]] \
  || fail "Copilot clean apply_patch must use the default permission flow"
printf 'if true; then\n' > "$REPO/patched.sh"
copilot_hook postToolUse "$(copilot_patch $'*** Begin Patch\n*** Update File: patched.sh\n@@\n+if true; then\n*** End Patch')" \
  | jq -e '.additionalContext | contains("patched.sh")' >/dev/null \
  || fail "Copilot post-tool check must cover files changed by apply_patch"
jq -e '[.hooks.preToolUse[0].matcher, .hooks.postToolUse[0].matcher] | all(test("(^|[|])apply_patch($|[|])"))' "$COPILOT_HOOKS" >/dev/null \
  || fail "Copilot hooks must match apply_patch"
copilot_hook preToolUse "$(copilot_patch "${ADD_PATCH//$'\n'/$'\r\n'}")" \
  | jq -e '.permissionDecision == "deny"' >/dev/null \
  || fail "Copilot apply_patch with CRLF line endings must still be guarded"
printf 'notes\n' > "$REPO/notes.txt"
copilot_hook preToolUse "$(copilot_patch $'*** Begin Patch\n*** Update File: notes.txt\n*** Move to: notes.ts\n@@\n+// @ts-ignore\n*** End Patch')" \
  | jq -e '.permissionDecision == "deny"' >/dev/null \
  || fail "Copilot apply_patch renaming into a guarded language must be scanned as that language"
rm -f "$REPO/notes.txt"
rm -f "$REPO/legacy.ts" "$REPO/patched.sh"
echo "  [PASS] Copilot apply_patch edits are guarded and checked"

# Monorepo: project dir is a subdirectory of the git repo
MONO="$TMP_DIR/mono"; mkdir -p "$MONO/infra/app/.terraform" "$MONO/infra/svc" "$TMP_DIR/bin2"
git -C "$MONO" init -q && git -C "$MONO" -c user.email=t@t -c user.name=t commit -q --allow-empty -m init
printf '#!/usr/bin/env bash\nd=${1#-chdir=}\n[[ -d "$d" ]] || { echo "no such dir $d"; exit 1; }\n[[ -d "$d/.terraform" ]] || { echo "not initialized: $d"; exit 1; }\n' > "$TMP_DIR/bin2/terraform"
printf '#!/usr/bin/env bash\necho "javac: cannot find symbol"; exit 1\n' > "$TMP_DIR/bin2/javac"
chmod +x "$TMP_DIR/bin2/"*
# Tracked-then-modified: git diff reports these relative to the repo top level.
echo 'resource "x" "y" {}' > "$MONO/infra/app/main.tf"
git -C "$MONO" add -A && git -C "$MONO" -c user.email=t@t -c user.name=t commit -qm tf
echo 'resource "x" "z" {}' > "$MONO/infra/app/main.tf"
PATH="$TMP_DIR/bin2:$PATH" CLAUDE_PROJECT_DIR="$MONO/infra" stop 0 "Monorepo subdir paths resolved" '{"stop_hook_active":false}'
echo 'resource "x" "y" {}' > "$MONO/infra/svc/main.tf"
PATH="$TMP_DIR/bin2:$PATH" CLAUDE_PROJECT_DIR="$MONO/infra" stop 0 "terraform skipped before init" '{"stop_hook_active":false}'
rm -rf "$MONO/infra/svc" "$MONO/infra/app"
touch "$MONO/infra/pom.xml"; echo 'class A {}' > "$MONO/infra/A.java"
PATH="$TMP_DIR/bin2:$PATH" CLAUDE_PROJECT_DIR="$MONO/infra" stop 0 "javac skipped in Maven/Gradle projects" '{"stop_hook_active":false}'
! grep -n 'mapfile' scripts/*.sh || fail "mapfile is unavailable in macOS bash 3.2"

# Cursor sends tool_input with "contents" for Write
pre 2 "Cursor Write payload (contents) is guarded" "$(jq -nc --arg f "$TMP_DIR/c.ts" '{tool_name:"Write",tool_input:{file_path:$f,contents:"const x = y as any;"}}')"

# Resolve the installed manifest from a separate copy, including paths with spaces.
CURSOR_ROOT="$TMP_DIR/cursor plugin"
mkdir -p "$CURSOR_ROOT"
cp -R .cursor-plugin .cursor hooks scripts skills assets "$CURSOR_ROOT/"
# Exercise the user-facing diagnostic from a separate consumer project.
probe="$CURSOR_ROOT/scripts/check-cursor.sh"
(cd "$OUT_DIR" && bash "$probe") || fail "Installed Cursor check failed"
mkdir -p "$TMP_DIR/no-jq"
if PATH="$TMP_DIR/no-jq" "$BASH" "$probe" >"$TMP_DIR/probe" 2>&1; then
  fail "Cursor check passed without jq"
fi
grep -q 'Install jq' "$TMP_DIR/probe" || fail "Cursor check did not explain missing jq"
if HATCHLOCK_DISABLED_LANGUAGES=typescript bash "$probe" >"$TMP_DIR/probe" 2>&1; then
  fail "Cursor check passed while TypeScript was disabled"
fi
grep -q 'Expected a denial' "$TMP_DIR/probe" || fail "Cursor check did not explain the skipped denial"
CURSOR_MANIFEST="$CURSOR_ROOT/.cursor-plugin/plugin.json"
CURSOR_HOOKS="$CURSOR_ROOT/$(jq -er '.hooks' "$CURSOR_MANIFEST")"
[[ -f "$CURSOR_HOOKS" ]] || fail "Cursor manifest points to missing hooks: $CURSOR_HOOKS"
[[ -f "$CURSOR_ROOT/$(jq -er '.logo' "$CURSOR_MANIFEST")" ]] || fail "Cursor logo missing"
[[ -f "$CURSOR_ROOT/$(jq -er '.rules' "$CURSOR_MANIFEST")/hatchlock-tight-diff.mdc" ]] || fail "Cursor rule missing"
[[ -f "$CURSOR_ROOT/$(jq -er '.skills' "$CURSOR_MANIFEST")/review-staged/SKILL.md" ]] || fail "Cursor review-staged skill missing"
CURSOR_COMMAND=$(jq -er '.hooks.preToolUse[] | select(.matcher == "Write") | .command' "$CURSOR_HOOKS") \
  || fail "Cursor hooks must guard Write"
cursor_write() {
  local payload
  payload=$(jq -nc --arg f "$OUT_DIR/example.${2:-ts}" --arg c "$1" '{tool_name:"Write",tool_input:{file_path:$f,contents:$c}}')
  (cd "$OUT_DIR" && CURSOR_PLUGIN_ROOT="$CURSOR_ROOT" bash -c "$CURSOR_COMMAND" <<<"$payload")
}
for ext in mts cts; do
  cursor_status=0
  cursor_write 'export const x = raw as any;' "$ext" >"$TMP_DIR/cursor-stdout" 2>"$TMP_DIR/cursor-stderr" || cursor_status=$?
  [[ "$cursor_status" -eq 2 ]] || fail "Cursor missed a new suppression in .$ext"
  cursor_write 'declare const x: any;' "d.$ext" | jq -e '.permission == "allow"' >/dev/null \
    || fail "Cursor should skip .d.$ext declarations"
  HATCHLOCK_DISABLED_LANGUAGES=typescript cursor_write 'const x = raw as any;' "$ext" | jq -e '.permission == "allow"' >/dev/null \
    || fail "TypeScript opt-out must include .$ext"
done
cursor_write 'const x: number = 1;' | jq -e '.permission == "allow"' >/dev/null || fail "Cursor clean write needs JSON allow"
cursor_status=0
cursor_write 'const x = y as any;' >"$TMP_DIR/cursor-stdout" 2>"$TMP_DIR/cursor-stderr" || cursor_status=$?
[[ "$cursor_status" -eq 2 ]] || fail "Cursor suppressed write needs exit 2, got $cursor_status"
grep -q 'HatchLock Guardrail' "$TMP_DIR/cursor-stderr" || fail "Cursor denial lost the guard diagnostic"
for cast in 'raw as any | null;' 'raw as any & User;' 'raw as any as User;' 'raw as any[];' 'raw as    any;' 'raw as any // temporary' 'raw as any /* temp */;' \
  'raw as any ?? other;' 'raw as any || other;' 'raw as any ? a : b;' 'raw as any satisfies User;' 'raw as any instanceof User;' 'raw as any!;' 'raw as any === other;'; do
  cursor_status=0
  cursor_write "const x = $cast" >"$TMP_DIR/cursor-stdout" 2>"$TMP_DIR/cursor-stderr" || cursor_status=$?
  [[ "$cursor_status" -eq 2 ]] || fail "Cursor missed a new cast: $cast"
done
cursor_status=0
cursor_write 'function parse(raw: unknown): any { return raw; }' >"$TMP_DIR/cursor-stdout" 2>"$TMP_DIR/cursor-stderr" || cursor_status=$?
[[ "$cursor_status" -eq 2 ]] || fail "Cursor missed an explicit any return type"
cursor_status=0
cursor_write 'export type User = any;' >"$TMP_DIR/cursor-stdout" 2>"$TMP_DIR/cursor-stderr" || cursor_status=$?
[[ "$cursor_status" -eq 2 ]] || fail "Cursor missed an explicit any type alias"
cursor_write 'export type User = { id: number };' | jq -e '.permission == "allow"' >/dev/null \
  || fail "Cursor should allow a concrete type alias"
cursor_write 'function parse(raw: unknown): unknown { return raw; }' | jq -e '.permission == "allow"' >/dev/null \
  || fail "Cursor should allow unknown return types"
cursor_write 'const x = raw as anything;' | jq -e '.permission == "allow"' >/dev/null \
  || fail "Cursor should allow longer type names"
cursor_status=0
cursor_write 'let merged: any & User = raw;' >"$TMP_DIR/cursor-stdout" 2>"$TMP_DIR/cursor-stderr" || cursor_status=$?
[[ "$cursor_status" -eq 2 ]] || fail "Cursor missed an any intersection annotation"
cursor_write '// never write `as any` or "as any" here' | jq -e '.permission == "allow"' >/dev/null \
  || fail "Cursor blocked quoted prose about as any"
cursor_write "$WAIVED" | jq -e '.permission == "allow"' >/dev/null || fail "Cursor default should honor a reason"
cursor_status=0
HATCHLOCK_ALLOW_INLINE=0 cursor_write "$WAIVED" >"$TMP_DIR/cursor-stdout" 2>"$TMP_DIR/cursor-stderr" || cursor_status=$?
[[ "$cursor_status" -eq 2 ]] || fail "Cursor must return exit 2 for a disabled waiver"
grep -q 'Inline exceptions are disabled' "$TMP_DIR/cursor-stderr" \
  || fail "Cursor must block self-granted exceptions when disabled"
printf '%s\n' "$WAIVED" >"$OUT_DIR/example.ts"
HATCHLOCK_ALLOW_INLINE=0 cursor_write "$WAIVED"$'\nfoo(2)' | jq -e '.permission == "allow"' >/dev/null \
  || fail "Cursor must preserve unchanged exceptions"
printf '// @ts-ignore legacy\r\nrun();\r\n' >"$OUT_DIR/example.ts"
cursor_write $'// @ts-ignore legacy\nrun(1);\n' | jq -e '.permission == "allow"' >/dev/null \
  || fail "Cursor should preserve existing directives across CRLF to LF conversion"
cursor_status=0
cursor_write $'// @ts-ignore legacy\nrun(1);\n// @ts-ignore legacy\nrun(2);\n' \
  >"$TMP_DIR/cursor-stdout" 2>"$TMP_DIR/cursor-stderr" || cursor_status=$?
[[ "$cursor_status" -eq 2 ]] || fail "Cursor must still block a copied directive"
[[ "$(grep -E '^[0-9]+:' "$TMP_DIR/cursor-stderr")" == '3:// @ts-ignore legacy' ]] \
  || fail "Cursor should report only the added directive on line 3"
echo "  [PASS] Cursor installed hook returns JSON allow or blocks with exit 2"

# Google Antigravity adapter: JSON in, JSON out, always exit 0
ag() { # ag <mode> <payload> -> prints adapter JSON
  PLUGIN_DATA="$TMP_DIR" ./scripts/antigravity-hook.sh "$1" <<<"$2"
}
AGW=$(jq -nc --arg f "$TMP_DIR/a.ts" '{toolCall:{name:"write_to_file",args:{TargetFile:$f,CodeContent:"// @ts-ignore\nlet x = 1;"}}}')
[[ "$(ag pre "$AGW" | jq -r .decision)" == "deny" ]] || fail "Antigravity: write_to_file with @ts-ignore should be denied"
AGR=$(jq -nc --arg f "$TMP_DIR/a.ts" '{toolCall:{name:"multi_replace_file_content",args:{TargetFile:$f,ReplacementChunks:[{TargetContent:"a",ReplacementContent:"b as any;"}]}}}')
[[ "$(ag pre "$AGR" | jq -r .decision)" == "deny" ]] || fail "Antigravity: multi_replace with as any should be denied"
AGOK=$(jq -nc --arg f "$TMP_DIR/a.ts" '{toolCall:{name:"replace_file_content",args:{TargetFile:$f,TargetContent:"a",ReplacementContent:"const b = 1;"}}}')
[[ "$(ag pre "$AGOK")" == "{}" ]] || fail "Antigravity: clean replace should pass with {}"
AGS=$(jq -nc --arg r "$REPO" '{conversationId:"t1",workspacePaths:[$r]}')
[[ "$(ag stop "$AGS" | jq -r .decision)" == "continue" ]] || fail "Antigravity: failing project should continue once"
[[ "$(ag stop "$AGS")" == "{}" ]] || fail "Antigravity: second stop in a row must not loop"
echo "  [PASS] Antigravity adapter: denies escape hatches, continues once on project errors"

a=$(./scripts/build-antigravity.sh)
for f in plugin.json hooks.json skills/tight-diff/SKILL.md scripts/antigravity-hook.sh scripts/guard-escape-hatches.sh assets/logo.png README.md; do [[ -e "$a/$f" ]] || fail "Antigravity package missing $f"; done
jq -e '.name=="hatchlock" and .displayName and .version and .logo and (.suggestedPrompts|length)<=3 and .author' "$a/plugin.json" >/dev/null || fail "Antigravity plugin.json incomplete"
jq -e '.hatchlock.PreToolUse[0].matcher | test("write_to_file")' "$a/hooks.json" >/dev/null || fail "Antigravity hooks.json matcher"
[[ ! -e "$a/hooks/hooks.json" && ! -e "$a/.claude-plugin" ]] || fail "Antigravity package must not carry Claude layout"
echo "  [PASS] Antigravity package builds"

# Host manifests stay in sync
for m in plugin.json .grok-plugin/plugin.json .cursor-plugin/plugin.json; do
  [[ "$(jq -r .version "$m")" == "$(jq -r .version .claude-plugin/plugin.json)" ]] || fail "$m version out of sync"
done
local_version=$(jq -er .version mcp/package.json)
[[ "$local_version" == "$(jq -r .version .claude-plugin/plugin.json)" ]] || fail "MCP package and plugin versions differ"
jq -e --arg name "$(jq -er .name mcp/package.json)" --arg version "$local_version" \
  'any(.packages[]; .registryType == "npm" and .identifier == $name and .version == $version)' \
  mcp/server.json >/dev/null || fail "Registry entry must reference the released npm package version"
# Directory metadata can be published independently of an npm release.
jq -e '.version | type == "string" and length > 0' mcp/server.json >/dev/null || fail "Missing registry metadata version"
[[ "$(jq -r .mcpName mcp/package.json)" == "$(jq -r .name mcp/server.json)" ]] || fail "mcpName must match server.json name"
grep -q "hatchlock@$(jq -r .version mcp/package.json)" mcp/README.md || fail "MCP README pins a stale version"
# Cursor clients must launch the checkout directly for staged review.
jq -e '. == {mcpServers:{hatchlock:{command:"node",args:["/absolute/path/to/HatchLock/mcp/index.mjs"]}}}' \
  docs/cursor/source.json >/dev/null || fail "Cursor source example must launch the local MCP server"
# Keep the Cline CLI commands and extension settings aligned without network access.
grep -Fxq "cline mcp install hatchlock -- npx -y hatchlock@$local_version" llms-install.md \
  || fail "Cline local command must reference the released package"
grep -Fxq 'cline mcp install hatchlock --transport http https://hatchlock.tahmid.space/mcp' llms-install.md \
  || fail "Cline hosted command must use the public endpoint"
sed -n '/^```json$/,/^```$/p' llms-install.md | sed '/^```/d' \
  | jq -es --arg pkg "hatchlock@$local_version" 'length == 1 and
      .[0].mcpServers.hatchlock == {command:"npx", args:["-y",$pkg], disabled:false, autoApprove:[]}' >/dev/null \
  || fail "Cline extension example must match the local command without auto-approval"
echo "  [PASS] Copilot, Grok, Cursor and MCP manifests in sync"

# Branding & policy
! grep -rniIE 'karpathy|andrej' --exclude=README.md --exclude=test-suite.sh --exclude-dir=docs --exclude-dir=.git --exclude-dir=.superpowers --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.astro --exclude-dir=.impeccable --exclude=PRODUCT.md . || fail "Karpathy branding outside README attribution"
! grep -rniIE 'polyglot' --exclude-dir=docs --exclude-dir=.git --exclude-dir=.superpowers --exclude-dir=node_modules --exclude-dir=dist --exclude-dir=.astro --exclude-dir=.impeccable --exclude=PRODUCT.md --exclude=README.md --exclude=test-suite.sh . | grep -v 'claude-code-polyglot' || fail "stale 'polyglot' name"
! ./scripts/lsp-doctor.sh | grep -iE 'coffee|sponsor|polar' || fail "sponsored text in doctor output"
jq -e '[.. | objects | has("version")] | any | not' .claude-plugin/marketplace.json >/dev/null || fail "version must live only in plugin.json"
echo "  [PASS] No personal branding, stale names, sponsored output, or duplicate versions"

# Skills shipped to OpenAI must be provider-neutral
! grep -niE '\bclaude\b' skills/{tight-diff,optimize,architect,clean}/SKILL.md || fail "provider-specific wording in portable skills"
echo "  [PASS] Portable skills are provider-neutral"

# OpenAI / ChatGPT skills-only package
CODEX=.codex-plugin/plugin.json
jq -e . "$CODEX" >/dev/null || fail "invalid $CODEX"
[[ "$(jq -r .version "$CODEX")" == "$(jq -r .version .claude-plugin/plugin.json)" ]] || fail "codex/claude versions differ"
[[ "$(jq -r .name "$CODEX")" == "hatchlock" ]] || fail "codex name must be hatchlock"
jq -e '.interface | (.displayName|length) <= 30 and (.shortDescription|length) <= 30
  and (.defaultPrompt|length) <= 3 and all(.defaultPrompt[]; length <= 128)
  and has("longDescription") and has("developerName") and has("category") and has("capabilities")
  and has("logo") and has("composerIcon") and has("privacyPolicyURL") and has("supportURL")' "$CODEX" >/dev/null \
  || fail "codex interface fields missing or too long"
[[ -f PRIVACY.md ]] || fail "PRIVACY.md missing"
PKG="$TMP_DIR/pkg"; mkdir -p "$PKG"
cp -R .codex-plugin skills scripts README.md LICENSE PRIVACY.md "$PKG/"
mkdir -p "$PKG/assets"
python3 -c 'import sys,zlib,struct
def c(t,d): return struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d))
open(sys.argv[1],"wb").write(b"\x89PNG\r\n\x1a\n"+c(b"IHDR",struct.pack(">IIBBBBB",64,64,8,2,0,0,0))+c(b"IDAT",zlib.compress(b"\0"*(64*3+1)*64))+c(b"IEND",b""))' "$PKG/assets/icon.png"
cp "$PKG/assets/icon.png" "$PKG/assets/logo.png"
"$PKG/scripts/build-openai-zip.sh" >/dev/null || fail "build-openai-zip.sh failed"
LIST=$(unzip -Z1 "$PKG/dist/hatchlock-openai.zip")
grep -qx '.codex-plugin/plugin.json' <<<"$LIST" || fail "zip lacks .codex-plugin/plugin.json"
grep -qx 'skills/tight-diff/SKILL.md' <<<"$LIST" || fail "zip lacks tight-diff skill"
! grep -E '^(hooks/|scripts/|skills/doctor/|\.lsp\.json|\.claude-plugin/)' <<<"$LIST" || fail "zip contains Claude-only parts"
rm "$PKG/assets/logo.png"
! "$PKG/scripts/build-openai-zip.sh" >/dev/null 2>&1 || fail "build must fail without icons"
echo "  [PASS] OpenAI skills-only package builds and excludes hooks, LSP, doctor"

# 4. Doctor
./scripts/lsp-doctor.sh >/dev/null
DOC="$TMP_DIR/doc"; mkdir -p "$DOC/node_modules/x"
printf 'x = 1\n' > "$DOC/app.py"; printf 'echo hi\n' > "$DOC/run.sh"; printf 'fn main(){}\n' > "$DOC/node_modules/x/a.rs"
OUT=$(cd "$DOC" && "$OLDPWD/scripts/lsp-doctor.sh")
grep -q 'pyright-lsp@claude-plugins-official' <<<"$OUT" || fail "doctor should suggest pyright-lsp for a Python repo"
grep -q 'bash-language-server' <<<"$OUT" || fail "doctor should list the bundled Bash server"
! grep -q 'rust-analyzer-lsp' <<<"$OUT" || fail "doctor should ignore languages only found in node_modules"
! grep -q 'zls' <<<"$OUT" || fail "doctor should hide servers for absent languages"
grep -q 'rust-analyzer-lsp' <<<"$(cd "$DOC" && "$OLDPWD/scripts/lsp-doctor.sh" --all)" || fail "doctor --all should list every language"
echo "  [PASS] Doctor shows only the languages in the project (and everything with --all)"
echo "  [PASS] lsp-doctor.sh executed cleanly"

# 5. Skills-only directory plugin: copies match the real skills, and nothing executable ships
DIR=directory/hatchlock-skills
for s in "$DIR"/skills/*/SKILL.md; do cmp -s "$s" "skills/${s#"$DIR"/skills/}" || fail "$s drifted from skills/; copy it again"; done
! find "$DIR" -type f ! -name '*.md' ! -name '*.json' ! -name '*.png' | grep -q . || fail "$DIR may hold only Markdown, JSON and PNG files"
! grep -rqE 'scripts/|\.sh\b|PLUGIN_ROOT' "$DIR" || fail "$DIR must not reference scripts"
[ "$(jq -r .version "$DIR/.claude-plugin/plugin.json")" = "$(jq -r .version .claude-plugin/plugin.json)" ] || fail "$DIR version must match the main plugin"
echo "  [PASS] Skills-only directory plugin matches skills/ and ships no scripts"

echo "All tests passed!"
