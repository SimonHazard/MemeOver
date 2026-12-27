#!/usr/bin/env bash
# Isolated dry runs: command strings go to the guards as JSON and are never evaluated.
set -eu
script_dir=$(cd "$(dirname "$0")" && pwd -P)
source "$script_dir/may-write.sh"
root=$(cd "$script_dir/../.." && pwd -P)
project=$root
count=0
fixture=$(mktemp -d "${TMPDIR:-/tmp}/memeover-hook-test.XXXXXX")
trap 'rm -rf -- "$fixture"' EXIT

# Verify .claude/hooks backward-compatibility symlink points to .agents/hooks.
[ -L "$root/.claude/hooks" ]
[ "$(cd "$root/.claude/hooks" && pwd -P)" = "$root/.agents/hooks" ]
# Rule cases run the shipped prefilter here, then one bun process judges them all in
# run_rule_cases: a wrapper and a bun per case exceeded the test timeout on a loaded machine.
# assert_wrapper covers the same path through the real hook.
rule_cases=()
assert_exit() {
  rule_cases+=("$1" "$2" "$3" "${4:-$project}" "$project")
}
run_rule_cases() {
  local i expected kind value cwd case_root verdict
  local verdicts="$fixture/verdicts"
  for ((i = 0; i < ${#rule_cases[@]}; i += 5)); do
    printf '%s\0' "${rule_cases[@]:i+1:4}"
  done | bun "$script_dir/protected-paths.mjs" batch > "$verdicts"
  i=0
  while IFS= read -r verdict; do
    expected=${rule_cases[i]} kind=${rule_cases[i+1]} value=${rule_cases[i+2]}
    if [ "$kind" = command ] && ! may_write "$value"; then verdict=0; fi
    if [ "$verdict" != "$expected" ]; then
      printf 'FAIL: %s expected %s, got %s: %s\n' "$kind" "$expected" "$verdict" "$value" >&2
      exit 1
    fi
    count=$((count + 1))
    i=$((i + 5))
  done < "$verdicts"
  # A crash or a short read must not pass as "nothing to check".
  if [ "$i" -eq 0 ] || [ "$i" -ne "${#rule_cases[@]}" ]; then
    printf 'FAIL: %s of %s rule cases judged\n' "$((i / 5))" "$((${#rule_cases[@]} / 5))" >&2
    exit 1
  fi
}
assert_wrapper() {
  expected=$1
  kind=$2
  value=$3
  cwd=${4:-$project}
  status=0
  if [ "$kind" = command ]; then
    payload=$(jq -nc --arg value "$value" --arg cwd "$cwd" '{cwd:$cwd,tool_input:{command:$value}}')
    hook=guard-protected-bash.sh
  else
    payload=$(jq -nc --arg value "$value" '{tool_input:{file_path:$value}}')
    hook=guard-protected-paths.sh
  fi
  output=$(printf '%s' "$payload" | CLAUDE_PROJECT_DIR="$project" bash "$root/.agents/hooks/$hook" 2>&1) || status=$?
  # A crash also exits 2 (fail closed), so a real block must not report "could not run".
  if [ "$status" -ne "$expected" ] || [[ "$output" == *"could not run"* ]]; then
    printf 'FAIL: %s expected %s, got %s: %s\n%s\n' "$kind" "$expected" "$status" "$value" "$output" >&2
    exit 1
  fi
  count=$((count + 1))
}
while IFS=$'\t' read -r expected command; do
  assert_exit "$expected" command "$command"
done <<'CASES'
0	cat bot/.env.example
0	grep -rn DISCORD_TOKEN bot/src
0	ls -la bot/data
0	cargo check --manifest-path app/src-tauri/Cargo.toml
0	bun run test
0	sed -n '1,20p' .claude/settings.json
0	cat bot/.env
0	cat bot/data/memeover.db
0	cp bot/.env.example app/.env.example
0	echo x > bot/metadata.json
0	rm -rf bot/database
0	rm -rf app/src-tauri/targeted
0	echo x > app/src/data-reader.ts
0	echo x > site/src/data/faq.ts
2	echo X > bot/.env
2	printf 'A=1\n' >> .env.local
2	sed -i '' 's/a/b/' .env
2	rm bot/data/memeover.db
2	cp foo bot/data/guilds.json
2	cat x | tee .claude/settings.local.json
0	rm -rf app/src-tauri/target/release
0	rm -rf app/src-tauri/target/native-e2e
2	cd bot && echo T > .env
2	rm -rf bot/data
2	rm -rf bot/data/
2	rm -rf 'bot/data'
2	rm -rf "bot/data/"
0	rm -rf app/src-tauri/target
0	rm -rf app/src-tauri/target/
0	rm -rf 'app/src-tauri/target'
0	rm -rf /tmp/project/app/src-tauri/target
2	rm -rf data
2	rm -rf other/nested/data/
2	echo x > other/data/custom.json
2	rm bot/data/memeover.db-wal
2	rm bot/data/memeover.db-shm
2	rm bot/data/guilds.json.bak
2	echo x > '.env'
2	echo x > ".env.local"
2	rm .env .env.example
2	rm .env.example.local
2	rm .env.example-backup
2	rm .env.example1
2	rm .env.example/child
2	rm .envrc
2	rm .environment
2	rm .env*
2	rm bot/.env*
2	chmod 600 .env
2	mv foo bot/data
2	install foo other/data/bar
2	echo x > bot/.env && echo done
2	echo x > bot/.env; echo done
2	truncate -s 0 .claude/settings.local.json
0	ln -s foo app/src-tauri/target
CASES

# Known limitations: literal paths alone cannot identify every write mechanism.
# These must never be mistaken for protection; none of the strings is executed.
assert_exit 0 command 'python3 -c "from pathlib import Path; Path(\"bot/.env\").write_text(\"x\")"'
assert_exit 0 command "perl -pi -e 's/a/b/' bot/.env"
assert_exit 0 command 'find bot/data -exec /bin/rm {} +'
assert_exit 0 command 'ls bot/data | xargs rm'
assert_exit 0 command 'f=.en; echo x > "${f}v"'

# Write commands resolved by verb, whatever the spelling of the command name.
for command in \
  'sqlite3 bot/data/memeover.db "DELETE FROM guilds"' \
  'unlink bot/data/memeover.db' \
  'touch bot/.env' \
  'dd if=/dev/null of=bot/.env' \
  '/bin/cp foo bot/data/memeover.db' \
  '/bin/rm bot/data/memeover.db' \
  '\rm bot/data/memeover.db' \
  '"rm" bot/data/memeover.db' \
  'sudo rm -rf bot/data' \
  'FOO=1 rm .env' \
  'env -i rm .env' \
  "bash -c 'rm -rf bot/data'" \
  'git rm bot/data/memeover.db' \
  'git -C bot rm data/memeover.db' \
  'git mv bot/data/memeover.db old.db' \
  'git clean -fdx bot/data' \
  'find bot/data -delete' \
  'shred .env' \
  'rmdir bot/data' \
  'rsync -a src/ bot/data/' \
  'cp -t bot/data foo' \
  'cp --target-directory=bot/data foo' \
  'sed -i.bak s/a/b/ bot/.env' \
  'cat bot/.env.example > bot/.env' \
  'echo x &> bot/.env' \
  'echo x 2> bot/.env' \
  $'cd bot\ncp x data/y' \
  'pushd bot && cp x data/y' \
  'if true; then cd bot; fi; cp x data/y' \
  '{ cd bot; cp x data/y; }'; do
  assert_exit 2 command "$command"
done

# Reads, prose and redirections that write no protected file stay allowed.
for command in \
  'cat bot/data/memeover.db 2>/dev/null' \
  'cp bot/data/memeover.db /tmp/memeover-backup.db' \
  'cp bot/.env.example /tmp/memeover-env.txt' \
  'cat bot/.env.example > /tmp/memeover-env.txt' \
  'ls bot/data > /tmp/memeover-list.txt' \
  'echo "the data layer" > notes.md' \
  $'cat > notes.md <<\'EOF\'\nThe guild data registry: rm -rf bot/data\nEOF' \
  $'git commit -m "$(cat <<\'EOF\'\nfix: data -> registry\nEOF\n)"' \
  'git commit -m "fix: data -> registry"' \
  'bun run test 2>&1 | tail -5' \
  'echo x >&2' \
  "sed -i 's/data/info/' notes.md" \
  "sed -n '/data/p' notes.md > /tmp/memeover-lines.txt" \
  'pushd .claude && popd && cp x settings.local.json' \
  'echo X > bot/.env.example' \
  'rm bot/.env.example' \
  'git clean -fd'; do
  assert_exit 0 command "$command"
done

# Rules apply below the project root, so a checkout under a data directory stays usable.
project=/mnt/data/MemeOver
assert_exit 0 command 'echo x > foo.ts'
assert_exit 0 command 'rm -rf src'
assert_exit 2 command 'rm -rf bot/data'
assert_exit 0 file src/foo.ts
assert_exit 2 file bot/data/memeover.db

# Removals and globs that contain an existing protected entry.
project="$fixture/guard"
mkdir -p "$project/bot/data" "$project/bot/src" "$project/app/src-tauri/target" "$project/other"
touch "$project/bot/data/memeover.db" "$project/bot/src/server.ts" "$project/other/file"
for command in 'rm -rf bot' 'rm -rf bot/*' 'rm -rf bot/dat?' 'mv bot /tmp/old-bot' 'rm -rf .' \
  'git clean -fdX' 'git -C bot clean -fdx' 'rsync -a --delete empty/ bot/' 'cp x bot/dat?/y' \
  'find . -name "*.log" -delete'; do
  assert_exit 2 command "$command"
done
assert_exit 2 command 'rm -rf ..' "$project/bot"
for command in 'rm -rf bot/src' 'rm *.log' 'mv foo bot' 'rsync -a src/ bot/' 'rm -rf other' \
  'rm -rf app/src-tauri/target' 'git -C app clean -fdx' 'git clean -fd'; do
  assert_exit 0 command "$command"
done
project=$root

# Both guards fail closed when bun cannot run; commands that write no file never need it.
mkdir -p "$fixture/no-bun"
for tool in jq sed cat dirname; do ln -s "$(command -v "$tool")" "$fixture/no-bun/$tool"; done
expect_closed() {
  status=0
  output=$(printf '%s' "$2" | PATH="$fixture/no-bun" "$BASH" "$root/.agents/hooks/$1" 2>&1) || status=$?
  if [ "$status" -ne 2 ] || [[ "$output" != *"could not run"* ]]; then
    printf 'FAIL: %s did not fail closed without bun (%s): %s\n' "$1" "$status" "$output" >&2
    exit 1
  fi
  count=$((count + 1))
}
expect_closed guard-protected-bash.sh '{"tool_input":{"command":"echo x > bot/.env"}}'
expect_closed guard-protected-paths.sh '{"tool_input":{"file_path":"bot/src/server.ts"}}'
printf '%s' '{"tool_input":{"command":"bun run test 2>&1 | tail -5"}}' |
  PATH="$fixture/no-bun" "$BASH" "$root/.agents/hooks/guard-protected-bash.sh"
count=$((count + 1))
# A prefilter that cannot run sed must hand the command to the rules, not allow it.
mkdir -p "$fixture/broken-sed"
printf '#!/bin/sh\nexit 1\n' > "$fixture/broken-sed/sed"
chmod +x "$fixture/broken-sed/sed"
(PATH="$fixture/broken-sed:$PATH" may_write 'echo x > bot/.env')
count=$((count + 1))

for file in bot/data bot/data/ bot/data/memeover.db-wal bot/data/guilds.json.bak other/data/custom.json app/src-tauri/target app/src-tauri/target/ app/src-tauri/target/release/foo .env .envrc .environment bot/.env.local .env.example.local .env.example/child .claude/settings.local.json; do
  assert_exit 2 file "$file"
done
for file in bot/src/server.ts app/src/data-reader.ts site/src/data/faq.ts bot/.env.example .env.example bot/database/file.json app/src-tauri/targeted/file.ts; do
  assert_exit 0 file "$file"
done

# Relative operands must stay protected after a cwd change or a literal cd.
assert_exit 2 command 'cp settings.json settings.local.json' "$root/.claude"
assert_exit 2 command 'rm memeover.db' "$root/bot/data"
assert_exit 2 command 'echo x > ../data/custom.json' "$root/bot/src"
assert_exit 2 command 'echo x > data/file.json' "$root/bot"
assert_exit 2 command '> data/file.json' "$root/bot"
assert_exit 2 command 'cd .claude; cp settings.json settings.local.json'
assert_exit 2 command 'cd bot/data && rm memeover.db'
assert_exit 2 command 'cd bot && cd data && rm -rf memeover.db'
assert_exit 2 command 'cd -- bot/data && rm -rf memeover.db'
assert_exit 2 command '(cd bot/data && rm -rf memeover.db)'
assert_exit 2 command 'cd "bot/data" && rm -rf "memeover.db"'
assert_exit 2 command 'rm -rf memeover.db' '/tmp/project with spaces/bot/data'
assert_exit 0 command 'rm -rf target' "$root/app/src-tauri"
assert_exit 0 command 'rm -rf ./target/native-e2e' "$root/app/src-tauri"
assert_exit 0 command 'cd app/src-tauri && rm -rf target/native-e2e'
assert_exit 0 command 'cat memeover.db' "$root/bot/data"
assert_exit 0 command 'cat settings.local.json' "$root/.claude"
assert_exit 0 command 'rm -rf target' "$root/app"
assert_exit 0 command 'rm settings.local.json' "$root/app"
assert_exit 0 command 'cp .env.example other.txt' "$root/bot"
assert_exit 0 command '(cd .claude && pwd); rm -rf settings.local.json'
run_rule_cases

# The real Claude Code wrapper: payload decoding, exit codes, cwd and project root.
assert_wrapper 0 command 'grep -rn DISCORD_TOKEN bot/src'
assert_wrapper 0 command 'echo x > app/src/data-reader.ts'
assert_wrapper 2 command 'rm -rf "bot/data/"'
assert_wrapper 2 command $'cd bot\ncp x data/y'
assert_wrapper 2 command 'cp settings.json settings.local.json' "$root/.claude"
assert_wrapper 0 command 'rm -rf target' "$root/app/src-tauri"
assert_wrapper 0 file bot/src/server.ts
assert_wrapper 2 file bot/data/memeover.db
assert_wrapper 2 file app/src-tauri/target/release/foo
project=/mnt/data/MemeOver
assert_wrapper 0 command 'rm -rf src'
assert_wrapper 2 command 'rm -rf bot/data'
project=$root

# Antigravity PreToolUse protocol: exit 0 + strict camelCase protojson on stdout.
assert_agy_pre() {
  expected=$1
  tool=$2
  value=$3
  cwd=${4:-$root}
  if [ "$tool" = run_command ]; then
    payload=$(jq -nc --arg root "$root" --arg cwd "$cwd" --arg cmd "$value" \
      '{hookEventName:"PreToolUse",workspacePaths:[$root],cwd:$cwd,toolCall:{id:"t1",name:"run_command",args:{CommandLine:$cmd}}}')
    hook=./hooks/guard-protected-bash.sh
  else
    payload=$(jq -nc --arg root "$root" --arg cwd "$cwd" --arg tool "$tool" --arg path "$value" \
      '{hookEventName:"PreToolUse",workspacePaths:[$root],cwd:$cwd,toolCall:{id:"t1",name:$tool,args:{Path:$path}}}')
    hook=./hooks/guard-protected-paths.sh
  fi
  err_file="$fixture/agy-pre.err"
  status=0
  stdout=$(cd "$root/.agents" && printf '%s' "$payload" | env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR bash "$hook" 2>"$err_file") || status=$?
  stderr=$(cat "$err_file")
  if [ "$status" -ne 0 ]; then
    printf 'FAIL: antigravity %s expected exit 0, got %s: %s\nstdout: %s\nstderr: %s\n' "$tool" "$status" "$value" "$stdout" "$stderr" >&2
    exit 1
  fi
  if [ "$expected" = allow ]; then
    if ! printf '%s' "$stdout" | jq -e 'keys == ["decision"] and .decision == "allow"' >/dev/null 2>&1; then
      printf 'FAIL: antigravity %s expected allow JSON, got: %s\n' "$tool" "$stdout" >&2
      exit 1
    fi
  else
    if ! printf '%s' "$stdout" | jq -e '(keys | sort) == ["decision","reason"] and .decision == "deny" and (.reason | length > 0) and (.reason | contains("could not run") | not)' >/dev/null 2>&1; then
      printf 'FAIL: antigravity %s expected deny JSON, got: %s\n' "$tool" "$stdout" >&2
      exit 1
    fi
  fi
  count=$((count + 1))
}

assert_agy_pre allow edit_file "$root/bot/src/server.ts"
assert_agy_pre allow write_file "$root/app/src/data-reader.ts"
assert_agy_pre allow edit_file "$root/bot/.env.example"
assert_agy_pre deny edit_file "$root/bot/.env"
assert_agy_pre deny write_file "$root/bot/data/memeover.db"
assert_agy_pre deny edit_file "$root/.claude/settings.local.json"
assert_agy_pre deny write_file "$root/app/src-tauri/target/release/foo"
assert_agy_pre allow run_command 'bun run test 2>&1 | tail -5'
assert_agy_pre allow run_command 'cat bot/.env'
assert_agy_pre allow run_command 'echo x > bot/metadata.json'
assert_agy_pre allow run_command 'rm -rf target' "$root/app/src-tauri"
assert_agy_pre deny run_command 'rm -rf bot/data'
assert_agy_pre deny run_command 'echo X > bot/.env'

# Antigravity fail-closed without bun: must STILL exit 0 with {"decision":"deny","reason":"..."}.
agy_closed_bash=$(cd "$root/.agents" && printf '%s' '{"hookEventName":"PreToolUse","workspacePaths":["'"$root"'"],"cwd":"'"$root"'","toolCall":{"id":"t1","name":"run_command","args":{"CommandLine":"echo x > bot/.env"}}}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/no-bun" "$BASH" ./hooks/guard-protected-bash.sh)
printf '%s' "$agy_closed_bash" | jq -e '.decision == "deny" and (.reason | contains("could not run"))' >/dev/null
count=$((count + 1))

agy_closed_path=$(cd "$root/.agents" && printf '%s' '{"hookEventName":"PreToolUse","workspacePaths":["'"$root"'"],"cwd":"'"$root"'","toolCall":{"id":"t1","name":"edit_file","args":{"Path":"'"$root"'/bot/src/server.ts"}}}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/no-bun" "$BASH" ./hooks/guard-protected-paths.sh)
printf '%s' "$agy_closed_path" | jq -e '.decision == "deny" and (.reason | contains("could not run"))' >/dev/null
count=$((count + 1))

agy_fast_allow=$(cd "$root/.agents" && printf '%s' '{"hookEventName":"PreToolUse","workspacePaths":["'"$root"'"],"cwd":"'"$root"'","toolCall":{"id":"t1","name":"run_command","args":{"CommandLine":"bun run test 2>&1 | tail -5"}}}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/no-bun" "$BASH" ./hooks/guard-protected-bash.sh)
printf '%s' "$agy_fast_allow" | jq -e 'keys == ["decision"] and .decision == "allow"' >/dev/null
count=$((count + 1))

# Codex PreToolUse Bash protocol: no CLAUDE_PROJECT_DIR, relies on cwd and exit 0 / exit 2 + stderr.
assert_codex_bash() {
  expected=$1
  cmd=$2
  cwd=${3:-$root}
  payload=$(jq -nc --arg cwd "$cwd" --arg cmd "$cmd" '{hook_event_name:"PreToolUse",tool_name:"Bash",cwd:$cwd,tool_input:{command:$cmd}}')
  status=0
  output=$(printf '%s' "$payload" | env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR bash "$root/.agents/hooks/guard-protected-bash.sh" 2>&1) || status=$?
  if [ "$status" -ne "$expected" ] || [[ "$output" == *"could not run"* ]]; then
    printf 'FAIL: codex bash expected %s, got %s: %s\n%s\n' "$expected" "$status" "$cmd" "$output" >&2
    exit 1
  fi
  count=$((count + 1))
}
assert_codex_bash 0 'bun run test'
assert_codex_bash 0 'cat bot/.env'
assert_codex_bash 0 'rm -rf target' "$root/app/src-tauri"
assert_codex_bash 2 'rm -rf bot/data'
assert_codex_bash 2 'echo X > bot/.env'

# Validate hook declarations and referenced scripts across Antigravity, Claude Code and Codex.
# 1. Claude Code (.claude/settings.json): never register a tree-wide writer at Stop; preserve permissions.
jq -e '
  (.permissions.deny | index("mcp__discord-docs__submit_feedback") != null) and
  ([.hooks.PreToolUse[] | select(.matcher == "Edit|MultiEdit|Write") | .hooks[].command] | any(contains(".agents/hooks/guard-protected-paths.sh"))) and
  ([.hooks.PreToolUse[] | select(.matcher == "Bash") | .hooks[].command] | any(contains(".agents/hooks/guard-protected-bash.sh"))) and
  ([.hooks.Stop[].hooks[].command] | all(contains("format-touched.sh") | not)) and
  ([.hooks.Stop[].hooks[].command] | any(contains(".agents/hooks/typecheck-touched.sh"))) and
  ([.hooks.PostToolUse[].hooks[].command] | any(contains(".agents/hooks/format-edited-file.sh")))
' "$root/.claude/settings.json" > /dev/null
while IFS= read -r cmd; do
  script=${cmd#\"\$CLAUDE_PROJECT_DIR\"/}
  [ -x "$root/$script" ]
done < <(jq -r '.hooks | .. | objects | select(has("command")) | .command' "$root/.claude/settings.json")

# 2. Antigravity (.agents/hooks.json): top-level named hooks, grouped Pre/PostToolUse, flat Stop.
jq -e '
  (.[ "guard-protected-paths" ].PreToolUse | type == "array" and length == 1 and .[0].matcher == "edit_file|write_file" and .[0].hooks[0].command == "bash ./hooks/guard-protected-paths.sh") and
  (.[ "guard-protected-bash" ].PreToolUse | type == "array" and length == 1 and .[0].matcher == "run_command" and .[0].hooks[0].command == "bash ./hooks/guard-protected-bash.sh") and
  (.[ "format-edited-file" ].PostToolUse | type == "array" and length == 1 and .[0].matcher == "edit_file|write_file" and .[0].hooks[0].command == "bash ./hooks/format-edited-file.sh") and
  (.[ "typecheck-touched" ].Stop | type == "array" and length == 1 and (.[0] | has("hooks") | not) and (.[0] | has("matcher") | not) and .[0].command == "bash ./hooks/typecheck-touched.sh") and
  ([.[] | .Stop? // [] | .[] | .command] | all(contains("format-touched.sh") | not))
' "$root/.agents/hooks.json" > /dev/null
while IFS= read -r cmd; do
  script=${cmd#bash }
  [ -x "$root/.agents/$script" ]
done < <(jq -r '.. | objects | select(has("command")) | .command' "$root/.agents/hooks.json")

# 3. Codex (.codex/hooks.json): top-level hooks object with Bash PreToolUse and Stop typecheck.
jq -e '
  ([.hooks.PreToolUse[] | select(.matcher == "Bash") | .hooks[].command] | any(. == "bash \"$(git rev-parse --show-toplevel)/.agents/hooks/guard-protected-bash.sh\"")) and
  ([.hooks.Stop[].hooks[].command] | all(contains("format-touched.sh") | not)) and
  ([.hooks.Stop[].hooks[].command] | any(. == "bash \"$(git rev-parse --show-toplevel)/.agents/hooks/typecheck-touched.sh\""))
' "$root/.codex/hooks.json" > /dev/null
# Codex runs them from the folder it was started in, which can be a workspace.
while IFS= read -r cmd; do
  script=$(cd "$root/bot" && bash -c "printf '%s' ${cmd#bash }")
  [ -x "$script" ]
done < <(jq -r '.hooks | .. | objects | select(has("command")) | .command' "$root/.codex/hooks.json")
codex_guard=$(jq -r '.hooks.PreToolUse[0].hooks[0].command' "$root/.codex/hooks.json")
status=0
jq -nc --arg cwd "$root/bot" '{hook_event_name:"PreToolUse",tool_name:"Bash",cwd:$cwd,tool_input:{command:"rm -rf data"}}' |
  (cd "$root/bot" && env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR bash -c "$codex_guard") > /dev/null 2>&1 || status=$?
[ "$status" -eq 2 ]
count=$((count + 1))

mkdir -p "$fixture/bin" "$fixture/app"
# Staged user work plus different unstaged work must survive both invocations.
printf 'staged user work\n' > "$fixture/app/user.ts"
git -C "$fixture" init -q
git -C "$fixture" add app/user.ts
printf 'unstaged user work\n' > "$fixture/app/user.ts"
cp "$fixture/app/user.ts" "$fixture/expected-user"
git -C "$fixture" show :app/user.ts > "$fixture/expected-index"
printf 'agent work\n' > "$fixture/app/agent file.ts"
cat > "$fixture/bin/bun" <<'STUB'
#!/usr/bin/env bash
set -eu
[ "$1" = run ]
[ "$2" = check:fix ]
[ "$3" = --no-errors-on-unmatched ]
[ "$4" = --files-ignore-unknown=true ]
[ "$5" = -- ]
[ -n "${FORMAT_TEST_LOG:-}" ]
printf 'called\n' >> "$FORMAT_TEST_LOG"
shift 5
for file in "$@"; do printf 'formatted agent work\n' > "$file"; done
STUB
chmod +x "$fixture/bin/bun"
export FORMAT_TEST_LOG="$fixture/formatter.log"
printf '{}' | PATH="$fixture/bin:$PATH" CLAUDE_PROJECT_DIR="$fixture" bash "$root/.agents/hooks/format-touched.sh"
[ ! -e "$FORMAT_TEST_LOG" ]
cmp "$fixture/expected-user" "$fixture/app/user.ts"
PATH="$fixture/bin:$PATH" CLAUDE_PROJECT_DIR="$fixture" bash "$root/.agents/hooks/format-touched.sh" 'app/agent file.ts'
cmp "$fixture/expected-user" "$fixture/app/user.ts"
git -C "$fixture" show :app/user.ts > "$fixture/actual-index"
cmp "$fixture/expected-index" "$fixture/actual-index"
[ "$(cat "$fixture/app/agent file.ts")" = 'formatted agent work' ]
[ "$(wc -l < "$FORMAT_TEST_LOG" | tr -d ' ')" = 1 ]
# The Edit/Write hook delegates to the same formatter for its single named file (Claude Code).
printf 'agent edit\n' > "$fixture/app/edited.ts"
printf '{"tool_input":{"file_path":"app/edited.ts"}}' |
  PATH="$fixture/bin:$PATH" CLAUDE_PROJECT_DIR="$fixture" bash "$root/.agents/hooks/format-edited-file.sh"
[ "$(cat "$fixture/app/edited.ts")" = 'formatted agent work' ]
cmp "$fixture/expected-user" "$fixture/app/user.ts"
[ "$(wc -l < "$FORMAT_TEST_LOG" | tr -d ' ')" = 2 ]

# Antigravity PostToolUse: formats on success and returns {}, skips when .error is non-empty.
printf 'agy edit\n' > "$fixture/app/agy-edited.ts"
agy_post_ok=$(cd "$root/.agents" && jq -nc --arg root "$fixture" --arg path "$fixture/app/agy-edited.ts" \
  '{hookEventName:"PostToolUse",workspacePaths:[$root],cwd:$root,toolCall:{id:"t2",name:"edit_file",args:{Path:$path}}}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/bin:$PATH" bash ./hooks/format-edited-file.sh)
printf '%s' "$agy_post_ok" | jq -e 'type == "object" and length == 0' >/dev/null
[ "$(cat "$fixture/app/agy-edited.ts")" = 'formatted agent work' ]
cmp "$fixture/expected-user" "$fixture/app/user.ts"
[ "$(wc -l < "$FORMAT_TEST_LOG" | tr -d ' ')" = 3 ]

printf 'agy failed edit\n' > "$fixture/app/agy-error.ts"
agy_post_err=$(cd "$root/.agents" && jq -nc --arg root "$fixture" --arg path "$fixture/app/agy-error.ts" \
  '{hookEventName:"PostToolUse",workspacePaths:[$root],cwd:$root,error:"Target not found",toolCall:{id:"t3",name:"edit_file",args:{Path:$path}}}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/bin:$PATH" bash ./hooks/format-edited-file.sh)
printf '%s' "$agy_post_err" | jq -e 'type == "object" and length == 0' >/dev/null
[ "$(cat "$fixture/app/agy-error.ts")" = 'agy failed edit' ]
[ "$(wc -l < "$FORMAT_TEST_LOG" | tr -d ' ')" = 3 ]

# Antigravity PostToolUse: formatter failure goes to stderr while stdout stays strictly {}.
mkdir -p "$fixture/fail-bin"
cat > "$fixture/fail-bin/bun" <<'STUB'
#!/usr/bin/env bash
printf 'formatter exploded\n'
exit 1
STUB
chmod +x "$fixture/fail-bin/bun"
agy_post_fail_err="$fixture/agy-post-fail.err"
agy_post_fail=$(cd "$root/.agents" && jq -nc --arg root "$fixture" --arg path "$fixture/app/agy-edited.ts" \
  '{hookEventName:"PostToolUse",workspacePaths:[$root],cwd:$root,toolCall:{id:"t4",name:"write_file",args:{Path:$path}}}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/fail-bin:$PATH" bash ./hooks/format-edited-file.sh 2>"$agy_post_fail_err")
printf '%s' "$agy_post_fail" | jq -e 'type == "object" and length == 0' >/dev/null
[[ "$(cat "$agy_post_fail_err")" == *"formatter exploded"* ]]

# Stop hook: respects stop_hook_active, propagates workspace dependents, and exits 2 on failure.
tc="$fixture/typecheck-repo"
mkdir -p "$tc/bin" "$tc/shared/src" "$tc/packages/ui/src" "$tc/scripts"
git -C "$tc" init -q
git -C "$tc" config user.email test@example.com
git -C "$tc" config user.name Test
printf 'base\n' > "$tc/README.md"
git -C "$tc" add README.md
git -C "$tc" commit --no-gpg-sign -q -m init
cat > "$tc/bin/bun" <<'STUB'
#!/usr/bin/env bash
set -eu
[ "$1" = run ]
printf '%s\n' "$2" >> "$TYPECHECK_LOG"
if [ "${TYPECHECK_FAIL:-}" = "$2" ]; then
  printf 'error in %s\n' "$2" >&2
  exit 1
fi
STUB
chmod +x "$tc/bin/bun"
run_tc() {
  local payload=$1
  rm -f "$tc/calls.log"
  TYPECHECK_LOG="$tc/calls.log" TYPECHECK_FAIL="${2:-}" \
    PATH="$tc/bin:$PATH" CLAUDE_PROJECT_DIR="$tc" \
    bash "$root/.agents/hooks/typecheck-touched.sh" <<< "$payload"
}
printf 'export const x = 1;\n' > "$tc/shared/src/protocol.ts"
run_tc '{"stop_hook_active":true}'
[ ! -e "$tc/calls.log" ]
run_tc '{"stop_hook_active":false}'
[ "$(tr '\n' ' ' < "$tc/calls.log")" = 'typecheck:bot typecheck:app typecheck:shared ' ]
rm "$tc/shared/src/protocol.ts"
printf 'export const y = 1;\n' > "$tc/packages/ui/src/button.tsx"
run_tc '{}'
[ "$(tr '\n' ' ' < "$tc/calls.log")" = 'typecheck:app typecheck:ui ' ]
rm "$tc/packages/ui/src/button.tsx"
printf 'export const z = 1;\n' > "$tc/scripts/helper.ts"
run_tc '{}'
[ "$(tr '\n' ' ' < "$tc/calls.log")" = 'typecheck:scripts ' ]
tc_status=0
tc_out=$(run_tc '{}' 'typecheck:scripts' 2>&1) || tc_status=$?
[ "$tc_status" -eq 2 ]
[[ "$tc_out" == *"error in typecheck:scripts"* ]]

# Stop hook (typecheck-touched.sh) across Antigravity and Codex.
stop_repo="$fixture/stop-repo"
mkdir -p "$stop_repo/bot/src" "$fixture/stop-bin"
git -C "$stop_repo" init -q
git -C "$stop_repo" -c user.email=test@example.com -c user.name=Test -c commit.gpgsign=false commit --no-gpg-sign --allow-empty -q -m init
printf 'export const x = 1;\n' > "$stop_repo/bot/src/touched.ts"
cat > "$fixture/stop-bin/bun" <<'STUB'
#!/usr/bin/env bash
set -eu
[ "$1" = run ]
[ "$2" = typecheck:bot ]
printf '%s\n' "$2" >> "$STOP_TEST_LOG"
if [ "${STOP_TEST_FAIL:-0}" = 1 ]; then
  printf 'bot/src/touched.ts(1,1): error TS2322: fake type error\n'
  exit 1
fi
STUB
chmod +x "$fixture/stop-bin/bun"
export STOP_TEST_LOG="$fixture/stop.log"

agy_stop_cont=$(cd "$root/.agents" && jq -nc --arg root "$stop_repo" \
  '{hookEventName:"Stop",workspacePaths:[$root],cwd:$root,terminationReason:"NO_TOOL_CALL",continuationActive:true}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/stop-bin:$PATH" bash ./hooks/typecheck-touched.sh)
printf '%s' "$agy_stop_cont" | jq -e 'keys == ["decision"] and .decision == "allow"' >/dev/null
[ ! -e "$STOP_TEST_LOG" ]

agy_stop_err_reason=$(cd "$root/.agents" && jq -nc --arg root "$stop_repo" \
  '{hookEventName:"Stop",workspacePaths:[$root],cwd:$root,terminationReason:"ERROR",continuationActive:false}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/stop-bin:$PATH" bash ./hooks/typecheck-touched.sh)
printf '%s' "$agy_stop_err_reason" | jq -e 'keys == ["decision"] and .decision == "allow"' >/dev/null
[ ! -e "$STOP_TEST_LOG" ]

agy_stop_pass=$(cd "$root/.agents" && jq -nc --arg root "$stop_repo" \
  '{hookEventName:"Stop",workspacePaths:[$root],cwd:$root,terminationReason:"NO_TOOL_CALL",continuationActive:false}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/stop-bin:$PATH" STOP_TEST_FAIL=0 bash ./hooks/typecheck-touched.sh)
printf '%s' "$agy_stop_pass" | jq -e 'keys == ["decision"] and .decision == "allow"' >/dev/null
[ "$(wc -l < "$STOP_TEST_LOG" | tr -d ' ')" = 1 ]

agy_stop_fail=$(cd "$root/.agents" && jq -nc --arg root "$stop_repo" \
  '{hookEventName:"Stop",workspacePaths:[$root],cwd:$root,terminationReason:"NO_TOOL_CALL",continuationActive:false}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/stop-bin:$PATH" STOP_TEST_FAIL=1 bash ./hooks/typecheck-touched.sh)
printf '%s' "$agy_stop_fail" | jq -e '(keys | sort) == ["decision","reason"] and .decision == "continue" and (.reason | contains("fake type error"))' >/dev/null
[ "$(wc -l < "$STOP_TEST_LOG" | tr -d ' ')" = 2 ]

jq -nc --arg cwd "$stop_repo" '{hook_event_name:"Stop",cwd:$cwd,stop_hook_active:true}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/stop-bin:$PATH" STOP_TEST_FAIL=1 bash "$root/.agents/hooks/typecheck-touched.sh"
[ "$(wc -l < "$STOP_TEST_LOG" | tr -d ' ')" = 2 ]

codex_stop_status=0
codex_stop_out=$(jq -nc --arg cwd "$stop_repo" '{hook_event_name:"Stop",cwd:$cwd,stop_hook_active:false}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/stop-bin:$PATH" STOP_TEST_FAIL=1 bash "$root/.agents/hooks/typecheck-touched.sh" 2>&1) || codex_stop_status=$?
[ "$codex_stop_status" -eq 2 ]
[[ "$codex_stop_out" == *"fake type error"* ]]
[ "$(wc -l < "$STOP_TEST_LOG" | tr -d ' ')" = 3 ]

jq -nc --arg cwd "$stop_repo" '{hook_event_name:"Stop",cwd:$cwd,stop_hook_active:false}' |
  env -u CLAUDE_PROJECT_DIR -u CODEX_PROJECT_DIR PATH="$fixture/stop-bin:$PATH" STOP_TEST_FAIL=0 bash "$root/.agents/hooks/typecheck-touched.sh"
[ "$(wc -l < "$STOP_TEST_LOG" | tr -d ' ')" = 4 ]

printf '%s guard dry runs, multi-agent hook contracts, stop checks and explicit formatter isolation passed.\n' "$count"
