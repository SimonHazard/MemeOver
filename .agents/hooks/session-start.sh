#!/usr/bin/env bash
# SessionStart hook for Claude Code. Its stdout joins the agent's context, so print only facts
# about this checkout that change what the agent should do. It never fails the session.
set -u
cat >/dev/null
root=${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd -P)}

# This file is sourced before each Bash call. In zsh an unmatched glob (`grep --include=*.ts`) or
# `echo ===` aborts the command: turn off those two errors only. `emulate sh` would also start arrays
# at 0, and `${pipestatus[1]}` would then report success for a failed `test | tail`.
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  # shellcheck disable=SC2016
  printf '%s\n' '[ -z "${ZSH_VERSION:-}" ] || setopt no_nomatch no_equals' >>"$CLAUDE_ENV_FILE"
fi

cd "$root" 2>/dev/null || exit 0
git rev-parse --verify -q HEAD >/dev/null 2>&1 || exit 0

# macOS has no `timeout`. Offline or without a key, the last known origin is still useful.
fetched=yes
GIT_TERMINAL_PROMPT=0 GIT_SSH_COMMAND="${GIT_SSH_COMMAND:-ssh -o BatchMode=yes -o ConnectTimeout=5}" \
  perl -e 'alarm 10; exec @ARGV' git fetch -q origin 2>/dev/null || fetched=no
main=origin/main
git rev-parse --verify -q "$main" >/dev/null || exit 0

version() { git show "$1:$2/package.json" 2>/dev/null | sed -n 's/^[[:space:]{]*"version": "\(.*\)".*/\1/p' | head -1; }
versions() { printf 'app %s, bot %s' "$(version "$1" app)" "$(version "$1" bot)"; }
# Squash merges leave no common commit: a branch is merged when merging it changes nothing.
merged() { [ "$(git merge-tree --write-tree "$main" "$1" 2>/dev/null | head -1)" = "$(git rev-parse "$main^{tree}")" ]; }

branch=$(git branch --show-current)
behind=$(git rev-list --count "HEAD..$main")
ahead=$(git rev-list --count "$main..HEAD")
dirty=$(git status --porcelain | wc -l | tr -d ' ')

case "${SHELL:-}" in
  # shellcheck disable=SC2016
  */zsh) echo 'The shell is zsh: put braces around a variable before a colon (`${ref}:app/x`), or it changes the path.' ;;
esac
echo "Checkout state when this session started:"
echo "- Folder: $root, branch: ${branch:-detached HEAD}, $(versions HEAD), $dirty uncommitted files."
[ "$fetched" = yes ] || echo "- origin could not be reached: what follows may be out of date."
echo "- $main: $(git log -1 --format='%h %s' "$main"), $(versions "$main")."
if [ "$behind" -gt 0 ]; then
  echo "- This checkout is behind $main (missing commits: $behind). Read current behavior, versions and plans from $main (\`git log HEAD..$main\`, \`git show $main:<path>\`), not from the files here."
fi
if [ "$ahead" -gt 0 ] && merged HEAD; then
  echo "- Branch ${branch:-HEAD} is already merged. Start new work on a new branch from $main."
fi

# The index in plans/README.md only knows this branch: count drafts and other branches too.
last_plan=$({
  git log --all --format= --name-only -- plans
  ls plans 2>/dev/null
  sed -n 's/.*num[^ ]* libre est \([0-9][0-9]*\).*/before \1/p' plans/README.md 2>/dev/null
} | awk '
  /^before / { n = $2 - 1 }
  /^(plans\/)?[0-9][0-9][0-9]-/ { sub(/^plans\//, ""); n = substr($0, 1, 3) + 0 }
  n > max { max = n }
  END { print max + 0 }')
if [ "$last_plan" -gt 0 ]; then
  printf -- '- Next plan number unused on any branch: %03d.\n' "$((last_plan + 1))"
fi

open_branches() {
  git for-each-ref --sort=-committerdate --count=40 \
    --format='%(refname:short) %(committerdate:relative)' refs/heads refs/remotes/origin |
    while read -r ref when; do
      name=${ref#origin/}
      case "$name" in main | HEAD | origin | "$branch") continue ;; esac
      [ -n "$(git log -1 --since='14 days ago' --format=%h "$ref")" ] || continue
      merged "$ref" && continue
      printf '%s (%s, %s)\n' "$name" "$when" "$(versions "$ref")"
    done | awk '!seen[$1]++' | head -8
}
open=$(open_branches)
if [ -n "$open" ]; then
  echo "- Other unmerged branches, whose files and version numbers may collide with yours:"
  printf '%s\n' "$open" | sed 's/^/  - /'
fi
exit 0
