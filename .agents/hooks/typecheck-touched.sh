#!/usr/bin/env bash
# Stop hook selecting TypeScript checks for touched workspaces.
# Auto-detects Antigravity (JSON decision on stdout + exit 0) vs Claude Code / Codex (exit 2 + stderr).
set -eu
script_dir=$(cd "$(dirname "$0")" && pwd -P)
repo_root=$(cd "$script_dir/../.." && pwd -P)
input=$(cat)
protocol=standard
if printf '%s' "$input" | jq -e '(.hookEventName != null) or (.continuationActive != null) or (.terminationReason != null) or (.workspacePaths != null)' >/dev/null 2>&1; then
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
  continuation=$(printf '%s' "$input" | jq -r '.continuationActive // false')
  termination=$(printf '%s' "$input" | jq -r '.terminationReason // empty')
  if [ "$continuation" = true ] || { [ -n "$termination" ] && [ "$termination" != NO_TOOL_CALL ]; }; then
    printf '{"decision":"allow"}\n'
    exit 0
  fi
  ws_root=$(printf '%s' "$input" | jq -r '.workspacePaths[0] // empty')
  cwd_raw=$(printf '%s' "$input" | jq -r '.cwd // empty')
  root=${ws_root:-$(resolve_root "$cwd_raw")}
else
  if [ "$(printf '%s' "$input" | jq -r '.stop_hook_active // false')" = true ]; then
    exit 0
  fi
  cwd_raw=$(printf '%s' "$input" | jq -r '.cwd // empty')
  root=${CLAUDE_PROJECT_DIR:-${CODEX_PROJECT_DIR:-$(resolve_root "$cwd_raw")}}
fi

cd "$root"
bot=false; app=false; shared=false; ui=false; browser=false; scripts=false
while IFS= read -r -d '' file; do
  case "$file" in
    bot/*.ts|bot/package.json|bot/tsconfig.json) bot=true ;;
    app/*.ts|app/*.tsx|app/package.json|app/tsconfig*.json) app=true ;;
    shared/*.ts|shared/package.json|shared/tsconfig.json) shared=true; bot=true; app=true ;;
    packages/ui/*.ts|packages/ui/*.tsx|packages/ui/package.json|packages/ui/tsconfig.json) ui=true; app=true ;;
    scripts/*.ts|tsconfig.scripts.json) scripts=true ;;
  esac
  case "$file" in
    test/browser/*|app/test/browser/*|playwright.config.ts|tsconfig.browser.json) browser=true ;;
  esac
done < <(
  if git rev-parse --verify HEAD >/dev/null 2>&1; then
    git diff --name-only -z HEAD
  fi
  git ls-files --others --exclude-standard -z
)

failed=false
errors=""
for workspace in bot app shared ui browser scripts; do
  case "$workspace" in
    bot) touched=$bot ;;
    app) touched=$app ;;
    shared) touched=$shared ;;
    ui) touched=$ui ;;
    browser) touched=$browser ;;
    scripts) touched=$scripts ;;
  esac
  if [ "$touched" = true ]; then
    output=$(bun run "typecheck:$workspace" 2>&1) || {
      failed=true
      if [ "$protocol" = antigravity ]; then
        if [ -n "$errors" ]; then
          errors="${errors}"$'\n'"[typecheck:$workspace]"$'\n'"${output}"
        else
          errors="[typecheck:$workspace]"$'\n'"${output}"
        fi
      else
        printf '%s\n' "$output" >&2
      fi
    }
  fi
done

if [ "$protocol" = antigravity ]; then
  if [ "$failed" = true ]; then
    jq -nc --arg reason "$errors" '{decision:"continue",reason:$reason}'
  else
    printf '{"decision":"allow"}\n'
  fi
  exit 0
fi

[ "$failed" = false ] || exit 2
