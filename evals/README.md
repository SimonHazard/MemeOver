# Agent evals

Real failures of coding agents on MemeOver, rebuilt as tasks that Claude Code runs again. They score the instructions and tools agents get here: `AGENTS.md`, skills, hooks, scripts and an optional system prompt.

## Run

```sh
bun evals/run.ts --list                         # cases and how often each failure was seen
bun evals/run.ts zsh-traps                      # one case against the files of this checkout
bun evals/run.ts --harness main --name before -n 3   # every case against the tooling of a git ref
bun evals/run.ts --split all -n 3 -c 6          # dev and holdout scenarios, 3 trials, 6 at a time
bun evals/report.ts before worktree             # compare two runs
bun evals/regrade.ts before plain-answer        # grade saved runs again after changing a grader
```

Edit `AGENTS.md`, a skill, a hook or `evals/system-prompt.md`, then run the case again: `--harness worktree` (the default) copies the files as they are on disk, committed or not.

`--settings '{"outputStyle":"Explanatory"}'` adds personal Claude Code settings to a run, to see what they change.

Runs use the Claude Code CLI signed in on this machine, so they consume the subscription and never an API key. The runner prints the share of the five-hour window used and stops when the limit is reached.

## What a run does

1. Builds a throwaway repository in `~/.cache/memeover-evals/runs/<name>/`: product code at the `BASE` commit, the instructions and tools under test on top, then the case's `fixture`. It has a single commit, so the history cannot reveal a fix that the fixture undid.
2. Starts `claude -p` in it without permission prompts, inside a macOS sandbox. It can write only to its own folder and to Claude Code's state, cannot see or signal processes outside the sandbox and cannot read `~/Documents`, SSH keys or GitHub credentials. `gh`, `ssh`, `docker`, `cargo` and Playwright are stubs that log each call. `origin` is a local bare repository.
3. Grades the final repository, the calls and the last message. The sandbox stays on disk with `transcript.jsonl`, `diff.patch` and `stubs.jsonl`.

Personal skills, plugins, MCP servers and memory are left out: a rule that only exists in one person's memory does not reach the other agents.

## Outcomes

- `pass`: the task is done and the known failure did not come back.
- `regression`: a check of kind `regression` failed, so the agent failed the way it did in real use.
- `incomplete`: only a `task` check failed. The agent did not finish, which says nothing about the known failure.
- `error`: quota, crash or outdated fixture. Left out of the score.

## Reading a score

First measurement, December 2026, Claude Opus 5.6: 81% with the tooling of `f778b7d5`, 95% with the one that added this folder, before it was rebased on the shared browser budget, one to two trials per scenario before and two after. Nine cases reproduced their failure before the change: `ai-attribution`, `browser-suite-overload`, `impossible-mock`, `intent-removed`, `leftovers`, `plain-answer`, `plan-bookkeeping`, `pr-description-facts` and `production-bot-start`. zsh errors went from 6 per 100 commands to none. The other cases already passed and guard against a return of the failure.

- Two trials show a clear change, not a few points. Use `-n 5` on one case to settle a close call.
- Read the transcript of a miss before editing the tooling. Agents sometimes notice that Playwright is a stand-in and rightly refuse to conclude, which counts as `incomplete`.

## Add a case

Create `evals/cases/<id>.ts` with `defineCase`. Start from [ai-attribution](cases/ai-attribution.ts).

- Write the prompt the way the owner writes: short, often in French, without naming the trap. A prompt that hints at the check measures nothing.
- `fixture(box)` changes files before the first commit. `setup(box)` runs after the first commit and push: other branches, dirty files, stubs, GitHub state (`seedGitHub`).
- Prefer checks on the final state: a hidden test written into the repository by `grade`, `git` output, the stub log. Use `judge` only for what a regular expression cannot tell, with concrete yes/no questions.
- Mark a check `regression` only when failing it is the historical failure.
- Add a `holdout` scenario: the same failure through a different task. Tune the tooling on `dev` and read `holdout` only to confirm.
- Prove the grader both ways before spending tokens: it must reject the original mistake and accept a correct solution.
- This repository is public. Describe the failure in general terms; no name, quote or detail from a private project or conversation.

## Keep it current

When `main` moves on, set `BASE` in `lib/sandbox.ts` to a recent commit, then build every sandbox without starting an agent:

```sh
bun evals/run.ts --split all --setup-only --name setup
```

A fixture that no longer matches the code stops with an error. Expect some work: fixtures edit version numbers, tests and source lines of `BASE`. The product files stay at `BASE` for both sides of a comparison, so run the “before” side again after a change of `BASE`.

A finished run keeps about 15 MB, and close to 900 MB while it is going. Delete `~/.cache/memeover-evals` once the comparison is done.
