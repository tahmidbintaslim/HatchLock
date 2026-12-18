# Turn compiler output into stable diagnostics and compare two runs.
# A diagnostic's identity is its file, error code and message. Line numbers
# are kept for display but not used for matching, so an edit that moves code
# up or down does not turn an old error into a new one.

def hl_relpath($root):
  (if $root != "" and startswith($root + "/") then .[($root | length) + 1:] else . end)
  | sub("^\\./"; "");

# Collapse whitespace and drop the project suffix dotnet appends to each line.
def hl_norm: gsub("\\s+"; " ") | sub(" \\[[^\\]]*proj\\]$"; "") | ltrimstr(" ") | rtrimstr(" ");

# file(line,col): rest  (tsc, dotnet)   or   file:line[:col]: rest  (cargo, go, javac, swift)
def hl_locate:
  (capture("^(?<path>[^\\s:(][^:(]*)\\((?<line>[0-9]+),[0-9]+\\): *(?<rest>.*)$")
   // capture("^(?<path>[^\\s:][^:]*):(?<line>[0-9]+):(?:[0-9]+:)? *(?<rest>.*)$"))
  // null;

# "error TS2322: msg", "error[E0308]: msg", "warning: msg"; anything else is an error message.
def hl_split:
  (capture("^(?<sev>error|warning|note|info|help)(?:\\[(?<code>[^\\]]+)\\]| +(?<code2>[A-Za-z]+[0-9]+))? *: *(?<msg>.*)$"; "i")
   | {sev: (.sev | ascii_downcase), code: (.code // .code2 // ""), msg})
  // {sev: "error", code: "", msg: .};

def hl_close: if .cur then .items += [.cur] | .cur = null else . end;

# Errors only. Indented lines and notes stay with the error above them.
def hl_parse($root):
  [split("\n")[] | sub("\r$"; "")]
  | reduce .[] as $l ({items: [], cur: null};
      ($l | hl_locate) as $m
      | if $m then
          ($m.rest | hl_split) as $r
          | if $r.sev == "error" then
              hl_close
              | .cur = {path: ($m.path | hl_relpath($root)), line: ($m.line | tonumber),
                        code: $r.code, message: ($r.msg | hl_norm), text: $l}
            elif $r.sev == "warning" then hl_close
            elif .cur then .cur.text += "\n" + $l
            else . end
        elif .cur and ($l | test("^\\s+\\S")) then .cur.text += "\n" + $l
        else hl_close end)
  | hl_close | .items
  | map(.text |= .[0:800]);

# A failed checker whose output names no file still counts as one diagnostic,
# keyed by its first lines, so a broken build is never reported as clean.
def hl_diagnostics($root; $rc):
  . as $raw | hl_parse($root) as $items
  | if ($items | length) == 0 and $rc != 0 then
      [{path: "", line: 0, code: "",
        message: ([$raw | split("\n")[] | select(test("\\S"))][0:3] | join(" ") | hl_norm),
        text: ($raw | split("\n")[0:20] | join("\n"))}]
    else $items end;

def hl_key: [.path, .code, .message] | tojson;
def hl_groups: group_by(hl_key) | map({key: (.[0] | hl_key), value: .}) | from_entries;

# Pair each old line with the nearest unpaired item; what is left over is unmatched.
def hl_unpaired($lines):
  reduce $lines[] as $o (.;
    if length == 0 then . else
      (to_entries | min_by((.value.line - $o) | fabs) | .key) as $i | del(.[$i])
    end);

# {new, fixed, still}: what this run added, what it cleared, and how many old ones remain.
def hl_compare($base; $now):
  ($base | hl_groups) as $b
  | ($now | hl_groups) as $n
  | ([$n | to_entries[] | .value as $cur | ($b[.key] // []) as $old
      | $cur | hl_unpaired($old | map(.line))[]]) as $new
  | ([$b | to_entries[] | .value as $old | ($n[.key] // []) as $cur
      | $old | hl_unpaired($cur | map(.line))[]]) as $fixed
  | {new: $new, fixed: $fixed, still: (($now | length) - ($new | length))};
