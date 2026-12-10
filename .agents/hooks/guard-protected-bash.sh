#!/usr/bin/env bash
# PreToolUse guard for common shell writes to protected paths; fails closed. The rules and
# their limits live in protected-paths.mjs: this wrapper only skips commands that cannot
# write a file, so most commands never start bun.
# Auto-detects Antigravity (JSON decision on stdout + exit 0) vs Claude Code / Codex (exit 2 + stderr).
set -eu
protocol=standard
on_error() {
  msg="Bash guard could not run: command blocked (check jq and bun)."
  if [ "$protocol" = antigravity ]; then
    if command -v jq >/dev/null 2>&1; then
      jq -nc --arg reason "$msg" '{decision:"deny",reason:$reason}'
    else
      printf '{"decision":"deny","reason":"%s"}\n' "$msg"
    fi
    exit 0
  fi
  printf '%s\n' "$msg" >&2
  exit 2
}
trap on_error ERR

script_dir=$(cd "$(dirname "$0")" && pwd -P)
repo_root=$(cd "$script_dir/../.." && pwd -P)
input=$(cat)
case "$input" in
  *'"hookEventName"'*|*'"toolCall"'*) protocol=antigravity ;;
esac

detected=$(printf '%s' "$input" | jq -r 'if (.hookEventName != null) or (.toolCall != null) then "antigravity" else "standard" end')
[ -z "$detected" ] || protocol=$detected

if [ "$protocol" = antigravity ]; then
  cmd=$(printf '%s' "$input" | jq -r '.toolCall.args.CommandLine // .toolCall.args.command // empty')
else
  cmd=$(printf '%s' "$input" | jq -r '.tool_input.command // empty')
fi

if [ -z "$cmd" ]; then
  if [ "$protocol" = antigravity ]; then
    printf '{"decision":"allow"}\n'
  fi
  exit 0
fi

# File descriptor duplication (2>&1) and /dev/null redirections write no file.
text=$(printf '%s' "$cmd" | sed -E 's/[0-9]*[<>]&([0-9]+-?|-)//g; s/(&|[0-9]*)>>?[[:space:]]*\/dev\/null//g')
# POSIX ERE (bash =~) has no \b, so word boundaries are spelled out.
writers='(>|(^|[^[:alnum:]_.-])(tee|rm|rmdir|unlink|shred|mv|cp|ln|install|truncate|touch|chmod|chown|dd|rsync|sqlite3|sed|clean|-delete)([^[:alnum:]_.-]|$))'
if ! [[ "$text" =~ $writers ]]; then
  if [ "$protocol" = antigravity ]; then
    printf '{"decision":"allow"}\n'
  fi
  exit 0
fi

resolve_root() {
  candidate=${1:-}
  if [ -z "$candidate" ]; then
    printf '%s\n' "$repo_root"
    return
  fi
  phys=$candidate
  if [ -d "$candidate" ]; then
    phys=$(cd "$candidate" && pwd -P)
  fi
  case "$phys" in
    "$repo_root"|"$repo_root"/*) printf '%s\n' "$repo_root" ;;
    *) printf '%s\n' "$candidate" ;;
  esac
}

cwd_raw=$(printf '%s' "$input" | jq -r '.cwd // empty')
if [ "$protocol" = antigravity ]; then
  ws_root=$(printf '%s' "$input" | jq -r '.workspacePaths[0] // empty')
  root=${ws_root:-$(resolve_root "$cwd_raw")}
  cwd=${cwd_raw:-$root}
  status=0
  reason=$(bun "$script_dir/protected-paths.mjs" command "$cmd" "$cwd" "$root" 2>&1) || status=$?
  if [ "$status" -eq 0 ]; then
    printf '{"decision":"allow"}\n'
    exit 0
  fi
  if [ "$status" -ne 2 ] || [ -z "$reason" ]; then
    reason="Bash guard could not run: command blocked (check jq and bun)."
  fi
  jq -nc --arg reason "$reason" '{decision:"deny",reason:$reason}'
  exit 0
fi

root=${CLAUDE_PROJECT_DIR:-${CODEX_PROJECT_DIR:-$(resolve_root "$cwd_raw")}}
cwd=${cwd_raw:-$root}
status=0
bun "$script_dir/protected-paths.mjs" command "$cmd" "$cwd" "$root" || status=$?
[ "$status" -eq 0 ] || [ "$status" -eq 2 ] || echo "Bash guard could not run: command blocked." >&2
[ "$status" -eq 0 ] || exit 2
