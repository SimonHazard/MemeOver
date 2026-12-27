# Browser regression tests

Use Bun 1.4.5+, Google Chrome and Playwright's WebKit browser:

```sh
bun install --frozen-lockfile
bunx playwright install webkit
bun run typecheck:browser
bun run test:browser
BROWSER_PRODUCTION=1 bun run test:browser
```

## Interactive browser checks

The installed Playwright ships an interactive CLI. From the repository root, keep
`bun run dev:site` running in one terminal and use a named browser session in another:

```sh
bun run playwright:cli --help
bun run playwright:cli -s=memeover-site open http://localhost:4321/ --browser=chrome
bun run playwright:cli -s=memeover-site snapshot
bun run playwright:cli -s=memeover-site close
```

For WebKit, install it with `bun run playwright install webkit` and use
`--browser=webkit`. CLI output goes to `.playwright-cli/`. Use local fixtures
and synthetic data for links and account state. Tauri APIs need the desktop fixture
or a native session.

## Regression suite

The production mode compiles the same components with the app Vite config into an ignored `app/dist-browser/` directory and serves them with Vite preview. Normal app builds do not include these fixtures.

The suite starts its own Vite server and runs on Chrome and WebKit. The port is derived from the
checkout path, so a temporary config must spread [playwright.config.ts](../../playwright.config.ts).
Google Chrome must be installed for the `chrome` project.

Locally, [machine-slots.ts](machine-slots.ts) makes the runs of all checkouts share the machine:

- They share 40% of the cores. A run that does not fit waits for its turn, and a wider `--workers` is
  refused. `BROWSER_SLOTS` changes the budget.
- Only one run at a time uses WebKit, with one worker. Do not work around that limit: on macOS,
  parallel WebKit workers crashed WindowServer, which closes the user session and every app in it.
  Name `--project=chrome` when WebKit is not needed, so the run does not wait for another one.

While iterating, run what the change affects. Before handing off, run the full suite once with
`BROWSER_PRODUCTION=1`, as CI does: on the dev server, four `discord-login.spec.ts` tests that count
requests fail even without any change.

```sh
bun run test:browser notifications.spec --project=chrome  # one file, one engine
bun run test:browser --last-failed                        # only what failed in the previous run
bun run test:browser --workers=2                          # let two checkouts run side by side
```

CI splits each engine into four shards of two workers, so tests of one file may run at the same time
on different machines. Keep each test independent. To replay a CI shard:

```sh
CI=1 BROWSER_PRODUCTION=1 bun run test:browser --project=webkit --shard=2/4 --workers=1
```

Coverage includes every overlay slider, keyboard and pointer input, bounds,
save/reload, switches, selection menus, text and media toggles, color controls,
accordion panels, tab activation, dialog focus/escape, button hover/reduced motion, disabled controls,
tooltips, scrolling, progress width, avatar fallback, toasts, confirmation dialogs,
profiles (create/replace/apply/import/export/delete), history (replay/mute/unmute/
clear), connection validation, language/theme, reduced motion and a small window.
First configuration (back/next/finish), screen selection and the About dialog/update check
are also covered. Failure cases include invalid profile files and failed persistence.
Overlay rendering tests also check centered author badges, a single badge background,
text/media with the configurable background on/off, long names and anonymous media, normal/reduced-motion popup entrances, repeated exits and replacements, readable attribution after cancelling or disabling its entrance, and all six reaction presets at the fade bounds.
The history also rests its animated pictures while the window is unfocused: the tests send the focus events
themselves, since Playwright keeps every page focused.
The browser source page (`/browser-source.html`) is tested with a mocked bot socket: link validation,
JOIN with the link's credentials, muted preview until a gesture, sound at once where autoplay is allowed, and no
request carrying the token. The Stream tab tests cover the opt-in source, busy ports, restart and
the desktop mute synchronized with the tray.

Browser source regressions also check that a changed link starts a new bot session without
old playback/queued items, that the link's moderation filters and install id apply, that one failed
liveness check changes nothing, and that consecutive failures silence the player and close the bot
connection until MemeOver serves the page again. A new instance reloads the page; an answer without
the instance header is never followed. HEAD probes must contain neither credentials nor a referrer,
and media requests carry no referrer either: Imgur answers 403 to a 127.0.0.1 referrer. An autoplay
probe that never settles draws no preview aid, and the whole page runs without reaching a Tauri API.
Preview aids fade unless the pointer moves. Live skip, clear and moderation controls travel in the
HEAD response, and the request reports the page's state. In production mode, one test serves the
page under `tauri.conf.json`'s CSP with the nonce Tauri adds, since no other test sends that header.

The source page must stay fully transparent outside memes (checked on real screenshot pixels), and
the real autoplay refusal runs in Chrome without a stub (production mode). `source-flow.spec.ts` follows the whole
feature on the real pages: enable the source, copy the link, load it, then skip, mute and clear from
the desktop. `desktop-overlay.spec.ts` runs the real `overlay.html` on the stub of `desktop-stub.ts`:
live desktop mute, the start-failure notice and history logging.

`overlay-blank.spec.ts` goes through everything the desktop overlay can draw. On Windows the web view
is hidden while the page reports that it is empty, so a new kind of content belongs in its list.

Nothing here runs the packaged app, the native server or streaming software: `browser_source.rs`
tests the server, and the checks needing real software stay manual.

`connection-recovery.spec.ts` runs both real pages against a mocked bot whose network fails without
closing the socket. Time is simulated. A test that lets more than 45 s pass on a joined overlay must
send a `PING`, as a real bot does every 30 s, or the overlay replaces the connection.

`frozen-download.spec.ts` stops the download of a synced video or sound halfway, from a real local
server. It moves the page's clock instead of waiting: `runFor` fires every check as time passing
does, and `fastForward` fires each timer once, as a computer waking up does.

`overlay-slow-media.spec.ts` serves the first half of a video and never the rest, which is all a player
sees of a connection too slow for it. It checks when the overlay starts it anyway: never before the
display time runs, nor when the video can still be seen whole. Chrome only, since Apple's player
waits by itself.

`overlay-preload.spec.ts` serves media from a local HTTP server to check what the overlay downloads and
when: the next item loads out of sight once the current one has, stays silent and at its start, and appears
from the same element without a second download. Items that leave the screen or the queue stop
downloading. A preload that fails, stops halfway or gets no answer is tried again on its turn, and a waiting player whose
sound is switched loads again right away.

`overlay-parity.spec.ts` opens the real `overlay.html` and `browser-source.html`, sends both the same
message with the same display settings, and compares their stylesheets, boxes and every computed
property. At different viewport sizes, it checks that every box and font size keeps the desktop's
proportions. The native side of `overlay.html` is a small stub that only provides the settings.

`overlay-images.spec.ts` answers for Discord's two media hosts. It compares every box with and without
a resized copy, then refuses, delays or silences the copies. Production mode adds the app's CSP.

`app/test/browser/settings.ts` mounts the actual settings application with Tauri's
official IPC/event mocks. Stores live only in the browser context's localStorage;
tests never read or write native settings, launch servers, or contact Discord.
`components.tsx` mounts the shared components in isolation for cases not exposed
by the application (range sliders, disabled options, tabs, progress).
The test pages are not production build entrypoints.

These tests verify the React interface in both engines. Native window actions,
autostart, updater installation, live Discord and operating-system dialogs still
require testing inside the packaged Tauri application.

On failure, `test-results/` contains Playwright's trace and error context. Both
`test-results/` and `playwright-report/` are ignored by Git.

The stream destination regressions cover live desktop suppression (including queued content, reactions, audio pause and history replays), persistence and keyboard selection, restoration on source disable, no fallback on source failure, and copied-link controls in both destinations. The History tab explains stream-only mode and disables Replay there, and Skip is enabled for the source only once a loaded page reports in.

## Native desktop smoke test

Run `bun run --cwd app test:native` from the repository root on a desktop with the Tauri build prerequisites and a graphical session. WebdriverIO launches a debug build with a separate app identifier, checks that the embedded overlay mounted, verifies settings navigation and closes settings to check that only the overlay remains. The embedded loopback driver is enabled by the `native-e2e` Cargo feature in debug builds. The production build uses the default features.

The native smoke test exercises window creation and the WebView. Use the browser fixtures above for media playback scenarios and an actual OBS source for streaming acceptance.
