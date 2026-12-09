#!/usr/bin/env bash
# PostToolUse formatter for the file named by Edit/Write (Claude Code) or edit_file/write_file (Antigravity).
# A formatter failure never blocks the agent.
set -eu
script_dir=$(cd "$(dirname "$0")" && pwd -P)
repo_root=$(cd "$script_dir/../.." && pwd -P)
input=$(cat)
protocol=standard
if printf '%s' "$input" | jq -e '(.hookEventName != null) or (.toolCall != null)' >/dev/null 2>&1; then
  protocol=antigravity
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

if [ "$protocol" = antigravity ]; then
  tool_error=$(printf '%s' "$input" | jq -r '.error // empty')
  if [ -n "$tool_error" ]; then
    printf '{}\n'
    exit 0
  fi
  ws_root=$(printf '%s' "$input" | jq -r '.workspacePaths[0] // empty')
  cwd_raw=$(printf '%s' "$input" | jq -r '.cwd // empty')
  root=${ws_root:-$(resolve_root "$cwd_raw")}
  file=$(printf '%s' "$input" | jq -r '.toolCall.args.Path // .toolCall.args.path // .toolCall.args.file_path // empty')
else
  cwd_raw=$(printf '%s' "$input" | jq -r '.cwd // empty')
  root=${CLAUDE_PROJECT_DIR:-${CODEX_PROJECT_DIR:-$(resolve_root "$cwd_raw")}}
  file=$(printf '%s' "$input" | jq -r '.tool_input.file_path // .tool_input.path // empty')
fi

if [ -n "$file" ]; then
  [[ "$file" == /* ]] || file="$root/$file"
  output=$(PROJECT_ROOT="$root" bash "$script_dir/format-touched.sh" "$file" 2>&1) || printf '%s\n' "$output" >&2
fi

if [ "$protocol" = antigravity ]; then
  printf '{}\n'
fi
exit 0
