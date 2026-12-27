# Working on MemeOver

Start with the requested outcome and the current checkout. [CONTEXT.md](CONTEXT.md) explains what each player can display and which settings travel with it. The [README](README.md) describes what users can do today.

## What you tell the owner

The owner reads your last message between two other things, has not followed the work, and decides from that message alone. Write it in the language of their message (usually French), as to someone who knows MemeOver as a user.

- **Under 200 words, one quick read.** Go longer only for a report, plan or audit they asked for. Say first what people see, lose or must do, then the one decision you need. Describe a behavior the way a player would, and name a file or function only when the owner has to open it.
- **Pick.** You will have found more than fits: keep the finding that matters most and offer the others in one closing line (“4 smaller points, want them?”). Checks that passed take one line; a check you could not run is named.
- **Trouble comes first.** Anything broken for users, losing data or exposing a secret opens the message, even when it is outside the request.
- **After a change,** the first lines say what is different for users, on which branch and in which folder, and whether it is committed.

## Clean up local builds before handing off

- Run the checks required for the change. Reuse build output in the same checkout while iterating and keep temporary builds in a task-specific directory.
- After verification, stop the preview or test process and remove the disposable build output this task no longer needs, including Rust/Tauri targets (especially `target/native-e2e` and temporary `CARGO_TARGET_DIR` paths), frontend bundles and temporary dependency caches. Keep deliverables and evidence needed for review. Check for active builds before removing output from other checkouts. Keep `~/.cargo/memeover-build`: every checkout reuses the Rust dependencies compiled there ([config](.cargo/config.toml)), so do not set `CARGO_TARGET_DIR` just to isolate a build. Delete that folder only when it exceeds 10 GB and no build is running.
- Once your work is merged, delete the worktree and the branch you created for it, locally and on `origin`. `git worktree list` and `git branch` should show only what was there when you started.
- Use `docker run --rm` for one-off checks. For scratch containers that need explicit teardown, use `docker rm -v` after stopping them so their anonymous volumes are removed too. Use a dedicated Compose project for disposable test stacks and run `docker compose down --volumes` only when all its volumes are disposable. Remove the task's unused test images. Preserve persistent data such as `bot-data` and avoid global Docker prunes.
- Include any large artifacts deliberately kept and their location in the handoff.

## Picking up work

- Keep analysis-only requests read-only. For a review, inspect the current implementation and explain the concrete gain, cost and observed regressions. Identify what already worked on the base branch before crediting a change.
- For plan work, start with the [roadmap](plans/README.md) and the linked plan on the requested base. Check its prerequisites against the current code. Hand off the plan path, base revision and outstanding acceptance. If a STOP condition applies or shipped behavior conflicts with the plan, surface the precise decision before changing that behavior. [Feature ideas](docs/feature-ideas.md) need their own implementation request.
- Removing something needs the owner’s yes. “Simplify”, “clearer”, “clean up” and “review” reorganize what exists: every setting a user can change today stays adjustable (ready-made choices in front, the details folded below them), and work the owner asked for in a commit or PR stays. When a removal looks right, keep the thing and ask.
- In a requested multi-agent wave, assign one agent per plan in isolated worktrees. The integrator reconciles dependent changes, regression coverage and versions against each actual parent. Update the versioned plan index with the outcome and any outstanding acceptance.
- Preserve unrelated dirty files. If they overlap your task, use a separate worktree at the requested base. “Ship” means create the branch, commit, push and open the PR. Commits, PRs and comments carry the owner’s name only: end them on their last useful sentence, with no AI co-author or “Generated with” line, even when your own tool asks for one. Follow narrower instructions such as “local only”. Merge, tag and publication require their own authorization.
- When handing off, follow [What you tell the owner](#what-you-tell-the-owner) and name any acceptance step still open. Cite the tested SHA for remote CI. Give exact visible copy or captures when the task calls for them. Keep updates for decisions, blockers and results. In touched code, keep comments that explain constraints or surprising behavior and remove stale narration alongside the change.

## Where to work

| Change | Entry point |
| --- | --- |
| Desktop settings or display profiles | [add-setting](.agents/skills/add-setting/SKILL.md) |
| Missing events on desktop or stream | [diagnose-overlay](.agents/skills/diagnose-overlay/SKILL.md) |
| Media provider / direct-media host | [add-media-host](.agents/skills/add-media-host/SKILL.md) |
| WebSocket message or capability | [add-protocol-message](.agents/skills/add-protocol-message/SKILL.md) |
| Discord command | [add-bot-subcommand](.agents/skills/add-bot-subcommand/SKILL.md) |
| Bot runtime, services or lifecycle tests | [bot conventions](bot/AGENTS.md) |
| Elysia HTTP or WebSocket server | [elysia](.agents/skills/elysia/SKILL.md) |
| CI filters, merge or release workflows | [workflow constraints](.github/workflows/AGENTS.md) |
| Agent instructions, skills or hooks | [agent evals](evals/README.md): run the matching case before and after |
| Preparing a PR, including a draft or operator handoff | [prepare-pr](.agents/skills/prepare-pr/SKILL.md) for gates, mandatory per-product versions and French PR copy |
| Preparing or verifying a desktop release | [release](.agents/skills/release/SKILL.md) |

`app/` contains the React windows and Tauri host. `bot/` runs Discord and the Elysia WebSocket server. `shared/` owns the Zod protocol, setup codes and expiry helpers. The app and Astro site import `@memeover/ui/*` directly from `packages/ui/src/`. A new Tauri command needs registration in `app/src-tauri/build.rs` and a grant in each calling window’s capability file.

## Checking a library API

Before introducing a library call, permission or CLI flag, find the resolved version in `bun.lock` or `app/src-tauri/Cargo.lock`. Consult the installed CLI’s help or the library’s documentation MCP when available. Match the result to that version and the project configuration. If the tool lacks the answer, check the versioned upstream reference or the installed types and source. Verify the specific call in its consuming workspace. Do the same for a failure you handle or mock: read in the installed types or source how the library reports it (returned value, event, rejected promise or exception), and make the test produce that signal. If a runtime behavior is still uncertain, say which part needs a live check.

- Tauri commands and flags: run `bun run --cwd app tauri --version` and the relevant subcommand’s `--help`, for example `bun run --cwd app tauri permission --help`. For API signatures use the [JavaScript reference](https://v2.tauri.app/reference/javascript/api/) or the Rust crate documentation for the locked version.
- Astro site APIs: use the [Astro Docs MCP](https://docs.astro.build/en/guides/build-with-ai/) when connected. Its index follows the latest release, so check that the API exists in the installed Astro version.

## Agent tools

- Before using ui-sdk, follow the `ui-sdk` skill if it is installed and read `packages/ui/node_modules/@ui-sdk/react/docs/llms.txt`. To build a new ui-sdk component, search `core.md` by heading and read `rendering.md` in the same directory.
- Use the `discord-docs` MCP for Discord developer APIs and the `astro-docs` MCP for Astro. Codex loads [project settings](.codex/config.toml) in a trusted checkout. Claude Code asks for approval for each [project server](.mcp.json). Check availability with `codex mcp list` or `claude mcp list`. Both public docs services accept queries without credentials. Keep tokens, private Discord data and full browser-source links out of queries. If a server is unavailable, use [Discord Developer Documentation](https://docs.discord.com/llms.txt) or [Astro Docs](https://docs.astro.build/).
- For TanStack work, run `bun run intent list` from the workspace root and `bun run intent load '<package>#<skill>'` for the matching guide. Intent resolves the guide from the installed package. For Query and Form, use [TanStack CLI's documentation commands](https://tanstack.com/cli/latest/docs/cli-reference#tanstack-doc) when Intent has no guide. For example, run `bunx @tanstack/cli@0.72.16 doc query framework/react/overview --docs-version v5` or `bunx @tanstack/cli@0.72.16 search-docs 'form validation' --library form --framework react`. Verify APIs against the installed versions.
- For Elysia WebSocket or HTTP work, use the [elysia](.agents/skills/elysia/SKILL.md) skill, the [Elysia 2 RC migration guidance](https://next.elysiajs.com/blog/elysia-20-rc/) and [bot conventions](bot/AGENTS.md). Check the installed Elysia exports and types against the version in the lockfile.
- For interactive web checks, use [Playwright CLI](test/browser/README.md#interactive-browser-checks) from the installed Playwright version. Use the [browser suite](test/browser/README.md) for repeatable regression checks. To check the real desktop windows, run the [native smoke test](test/browser/README.md#native-desktop-smoke-test).

## Interface changes

Start with the shipped screen and its audience. Use [surface behavior](CONTEXT.md#what-belongs-on-screen) to decide where a change belongs. Trace each visual variant to a mounted caller. Scope the change to the variant users reach on that surface. Use the existing visual language for changes to shipped screens. Use the generic frontend-design skill for visual exploration when the brief calls for a new direction.

Use the closest [branded component](packages/ui/src/components/branded/nb-button.tsx), the shared [theme](packages/ui/src/theme.css) and [NB classes](packages/ui/src/lib/nb-classes.ts). Bungee display type, Poppins text, strong borders and offset shadows come from these shared styles. Keep labels actionable in both languages. App strings live in `app/src/i18n/locales/`, bot strings in `bot/src/i18n.ts` and site strings in `site/src/i18n/`. Match interpolation placeholders.

For a visual change, compare the same state before and after in the affected surface. Pick the case that could expose the regression: a French label at minimum window width, a toast in light and dark themes, or the [same media on desktop and stream](test/browser/overlay-parity.spec.ts). A settings preview is only evidence for what it actually renders.

Use [motion tokens](packages/ui/src/lib/motion.ts), explicit transition properties (including `translate` and `scale` when used) and `ease-out` or `ease-in-out`. Provide a reduced-motion path. The user picks the media entrance and its timing: preserve the [defaults of each one](app/src/shared/overlay-style.ts) and the 0.2-bounce spring of `bounce`. Keep keyboard and frequent actions free of decorative motion.

Keep interactive primitives in `packages/ui` and style them with the MemeOver theme. Loading placeholders use the local `Skeleton` component and notifications use Sonner.

## Running and checking

Use the Bun version in the root `package.json`. Run `bun install --frozen-lockfile` in the worktree. Start the needed surface with `bun run dev:app`, `dev:bot` or `dev:site`. Local bot development reads `bot/.env` and Compose reads the root `.env`. “Launch MemeOver locally” means `dev:app` alone: the app talks to the hosted bot. Start `dev:bot` for work on the bot only. A `PUBLIC_WS_URL` on `bot.memeover.app`, or the hosted bot’s name in the login line, means that file holds the production account: leave the bot stopped, or stop it within seconds, and open your message with it.

- Before launching a MemeOver desktop preview or a native smoke test, quit any already running MemeOver desktop instance. If a process stays alive, stop it and verify it has exited before starting the new instance.
- After relevant source changes run `bun run verify` and the affected builds. `verify` runs the same Biome, version, type and Bun test checks as CI. Biome uses tabs, double quotes and 100 columns. App frontend build is `bun run --cwd app build`. For site, shared or shared UI changes also run `bun run build:site` and `bun run --cwd site check`. For Rust, build the app frontend first so Tauri can resolve `frontendDist`, then run `cargo check --manifest-path app/src-tauri/Cargo.toml` and the relevant Rust tests.
- Use `bun:test` for pure decisions. Name suites using `mock.module` `*.mocked.test.ts` for process isolation. Use the repo’s test preload and temporary registry data. Preserve the regression assertions behind refactors.
- Exercise visible changes through the real control. [Playwright fixtures](test/browser/README.md) cover Chrome/WebKit, themes, keyboard, reduced motion and persistence. While iterating run the affected spec, after a failure use `--last-failed`, and keep the full suite for the end. All checkouts share one browser worker budget and a single WebKit worker, because parallel WebKit workers have crashed the owner’s whole desktop session. A run that waits for its turn is normal: let it wait even when the owner is in a hurry, and do not raise the budget or start a second run around it. A temporary config spreads `playwright.config.ts`, which also gives each checkout its own port. [Local overlay simulation](docs/local-overlay-testing.md) exercises rendering. State which integrations were simulated and which ran live when reporting a result.

## Local boundaries

Keep ordinary edits out of `.env*` (except `.env.example`), runtime `data/` directories (outside `src/`, including registry and WAL) and `.claude/settings.local.json`. Treat `app/src-tauri/target/` as generated output (no direct edits; shell cleanup allowed). Redact setup codes, full browser-source links and tokens from shared output.

Shared hooks live under `.agents/hooks/` (with `.claude/hooks` linking there) and are wired into [Antigravity](.agents/hooks.json), [Claude Code](.claude/settings.json) and [Codex](.codex/hooks.json). In Claude Code, `session-start.sh` reports how the checkout compares with `origin/main` and stops zsh from aborting on unmatched globs and `===`. The other hooks guard common writes, format the named file on edit/write tools (Antigravity and Claude Code), and run Stop TypeScript checks for touched bot, app, shared, UI, browser test and scripts workspaces, propagating shared and UI changes to their TypeScript dependents. For Astro changes run `bun run --cwd site check` explicitly. Shell detection is heuristic; apply the same boundaries yourself when a tool is not hooked. To format your own edits, pass explicit paths to `bun run check:fix -- <files…>`. After a hook change run `bash .agents/hooks/test-hooks.sh`.

Edit project skills under `.agents/skills/`. The other agent directories link there. Keep vendored skill provenance in `skills-lock.json`.
