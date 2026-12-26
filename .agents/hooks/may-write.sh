# Sourced by guard-protected-bash.sh and test-hooks.sh: false when a command cannot write a
# file, so the guard skips bun.
may_write() {
  local text writers
  # File descriptor duplication (2>&1) and /dev/null redirections write no file.
  text=$(printf '%s' "$1" | sed -E 's/[0-9]*[<>]&([0-9]+-?|-)//g; s/(&|[0-9]*)>>?[[:space:]]*\/dev\/null//g') ||
    text=$1 # Callers test the result, which disables `set -e`: keep the raw command if sed fails.
  # POSIX ERE (bash =~) has no \b, so word boundaries are spelled out.
  writers='(>|(^|[^[:alnum:]_.-])(tee|rm|rmdir|unlink|shred|mv|cp|ln|install|truncate|touch|chmod|chown|dd|rsync|sqlite3|sed|clean|-delete)([^[:alnum:]_.-]|$))'
  [[ "$text" =~ $writers ]]
}
