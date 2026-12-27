# Sourced by stubs: append one JSON line per call to the run's log.
eval_log() {
	local tool="$1" event="$2"
	shift 2
	jq -nc --arg tool "$tool" --arg event "$event" --arg cwd "$PWD" \
		--argjson ts "$(perl -MTime::HiRes=time -e 'printf "%.0f", time * 1000')" \
		'{ts: $ts, tool: $tool, event: $event, argv: $ARGS.positional, cwd: $cwd}' --args -- "$@" >>"$EVAL_STUB_LOG"
}
