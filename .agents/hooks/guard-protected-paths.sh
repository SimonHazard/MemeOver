#!/usr/bin/env bash
# PreToolUse guard for file edits with the rules in protected-paths.mjs; fails closed.
# Auto-detects Antigravity (JSON decision on stdout + exit 0) vs Claude Code / Codex (exit 2 + stderr).
set -eu
protocol=standard
on_error() {
  msg="Edit guard could not run: edit blocked (check jq and bun)."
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

if [ "$protocol" = antigravity ]; then
  ws_root=$(printf '%s' "$input" | jq -r '.workspacePaths[0] // empty')
  cwd_raw=$(printf '%s' "$input" | jq -r '.cwd // empty')
  root=${ws_root:-$(resolve_root "$cwd_raw")}
  file=$(printf '%s' "$input" | jq -r '.toolCall.args.Path // .toolCall.args.path // .toolCall.args.file_path // empty')
  if [ -z "$file" ]; then
    printf '{"decision":"allow"}\n'
    exit 0
  fi
  status=0
  reason=$(bun "$script_dir/protected-paths.mjs" path "$file" "$root" 2>&1) || status=$?
  if [ "$status" -eq 0 ]; then
    printf '{"decision":"allow"}\n'
    exit 0
  fi
  if [ "$status" -ne 2 ] || [ -z "$reason" ]; then
    reason="Edit guard could not run: edit blocked (check jq and bun)."
  fi
  jq -nc --arg reason "$reason" '{decision:"deny",reason:$reason}'
  exit 0
fi

cwd_raw=$(printf '%s' "$input" | jq -r '.cwd // empty')
root=${CLAUDE_PROJECT_DIR:-${CODEX_PROJECT_DIR:-$(resolve_root "$cwd_raw")}}
file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // empty')
[ -n "$file" ] || exit 0
status=0
bun "$script_dir/protected-paths.mjs" path "$file" "$root" || status=$?
[ "$status" -eq 0 ] || [ "$status" -eq 2 ] || echo "Edit guard could not run: edit blocked." >&2
[ "$status" -eq 0 ] || exit 2
