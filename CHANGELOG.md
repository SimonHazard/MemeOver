# CHANGELOG

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog and this project adheres to Semantic Versioning.

Each heading is a published version of the app. Bot changes are listed under the app version that followed them, and can reach the official bot earlier.

## [Unreleased]

## [1.25.19]

### Fixed

- App/site (1.25.19): on Windows, you can run the installer of another version while MemeOver has an update waiting. When the installer closed it, MemeOver started its own update at the same time: the installer failed with “Unable to uninstall!”, or finished and left you on the waiting version instead of the one you chose. This works once 1.25.19 is installed. From an older version, quit MemeOver from the tray and wait about ten seconds before you start the installer.

## [1.25.18]

### Changed

- App/site (1.25.17): no behavior change. Shared components lose the variants and styles that no screen used.
- App/site (1.25.16): no behavior change. The switches of the settings window save through one shared path.
- App/site (1.25.15), bot (1.11.5): no behavior change. Saved settings are checked by shorter code, compared with the previous version on 250,000 inputs, and unused shared code is gone.
- App/site (1.25.14): no behavior change. The overlay window has a single creation path and the code left from the mobile template is gone.
- Bot (1.11.4): no behavior change. The server, the server registry, the Discord sign-in and the command panels are written with less code.

## [1.25.13]

### Fixed

- App/site (1.25.12): when an update fails, the message tells whether the check, the download or the installation failed. On Windows, the tray icon leaves with MemeOver when an update installs.
- App/site (1.25.11): on the Dedicated server tab, clicking a label selects its field and screen readers announce every field and button by its purpose. Git and Bun are no longer reported missing while the check is running, the install folder can be emptied and typed again, and a local connection that cannot be saved shows an error.
- App/site (1.25.10): when Twitch asks you to sign in again, the Stream tab says so instead of silently going back to “Connect Twitch”. The sign-in code stays on screen when no browser opens or a request to Twitch fails. After a server removed MemeOver or changed its token, a rejected new code shows its own message. The browser source alert is no longer cut short by a lost connection to the bot. A setup code pasted with its label or the whole Discord message keeps the address of your own bot. Twitch texts are no longer cut in the middle of an emoji.
- App/site (1.25.9): in the Overlay tab, the primary screen can be chosen again when the saved one is unplugged, and sizes in pixels follow the screen that shows the overlay. In the editor, the avatar stops at the limit when the name brings it along, and the shadow of the text is no longer cut at the edge of its box. A failed profile shows one message instead of two, and the “off-screen” label is readable. Ctrl + keypad = on Windows and Ctrl + Num Lock on Linux are refused: they set another shortcut. A profile name is no longer cut in the middle of an emoji.
- App/site (1.25.8): history dates and times follow the language chosen in the app. The dashboard shows the latest media again after a quick change of tab, and its preview slides from the right side. A name that starts with an emoji keeps it whole in the avatar placeholder. In French, the corner button of a dialog is announced as “Fermer”.
- App/site (1.25.7): Repair, on a self-hosted server, uses the address and the port shown in the form. It could write an address nobody can reach, or ignore your change and still announce success. After a restart, the form shows the port, address and Client ID of the installed server, and its other `.env` lines are kept.
- App/site (1.25.6): the size of the text and of the reactions can be typed on the keyboard. Each digit was corrected at once, so 36 became 96. The Twitch rewards list loads again when you open the app some hours after connecting, instead of asking you to reconnect. Replaying a MemeOver from someone you hid is no longer cut when you change a setting. The reactions text now says that your server's custom emoji are displayed.
- Bot (1.11.2): long captions no longer end in half an emoji, and a media link that ends with a fragment such as `#t=5` is recognized. `/memeover status` no longer says that broadcasting is active on a server that is not set up. The bot shows its Discord status again after Discord opens a new session. For self-hosting, the image's health check follows `WS_PORT`, and the log of a refused Discord sign-in gives the step and the HTTP status, so a wrong client secret can be told from an outage.
- Bot (1.11.1): `/memeover secret` now says when no overlay is connected instead of announcing that the meme was sent, and the same media can be sent again right away.

## [1.25.5]

### Changed

- App/site (1.25.5): on Windows, an overlay with nothing to show no longer takes part in drawing each frame of the game below it. It comes back as soon as a meme, a reaction or a notification arrives, and its window stays in place for captures.
- App/site (1.25.3): queued memes now follow each other with little or no blank screen in between, even on a slow connection. The next one downloads out of sight once the one on screen has loaded. A meme that is skipped, removed or done no longer keeps downloading behind the next ones. Some systems still finish an image they have started.

### Fixed

- App/site (1.25.4): on Windows, an automatic update is no longer lost when the PC shuts down with MemeOver still running. Windows stopped the installer, so MemeOver stayed on its old version and downloaded the update again every time. The download is now kept and installed the next time MemeOver starts with Windows: the overlay disappears for about two seconds, once per update. When you open MemeOver yourself, quit it from the tray or use Restart to install the update, as before.
- App/site (1.25.2): on Windows, the overlay no longer takes the keyboard when MemeOver starts, so what you type stays in the application you were using. MemeOver also no longer uses the processor for every mouse move after it starts or after you close its settings.

## [1.25.1]

### Added

- App/site (1.25.0): with Discord sign-in, the Dashboard shows who is connected to your server. Hide someone's MemeOvers and reactions on your overlay only, in one click. In the history, Send to… plays an item on one person's overlay, signed with your name. If you connected with a setup code, sign in from the Dashboard without picking your server again. Your name and avatar are then visible to the other people signed in with Discord on that server. Needs the official bot 1.11.0 or later.
- Bot (1.11.0): list the people signed in with Discord on a server and deliver a MemeOver to one of them. The bot checks server membership and signs each send with the sender's account. Older apps and self-hosted bots without Discord sign-in are unchanged.
- Bot (1.10.0): when someone adds the bot to a server, it now posts a short welcome message that explains the three steps, with a "Set up this server" button for managers and a link to the app. The new `/memeover invite` command, open to everyone, posts a card with buttons to add MemeOver to another server and to get the app. `/memeover help` has the same buttons, and the notice sent after 48 hours without an overlay can set the server up again in one click.
- Bot (1.9.0): the bot's Discord status changes every minute between the overlays connected right now, the number of memes sent through MemeOver and a reminder that memeover.app exists. The meme total starts at zero with this version, counts only memes that reached at least one overlay, and appears in the status from 1,000. Self-hosted bots show their own numbers.

### Changed

- Bot (1.10.2): the bot's Discord status no longer shows the "Memes on your screen → memeover.app" line. It keeps the overlays connected right now and, from 1,000, the number of memes sent.

### Fixed

- App/site (1.25.1): your overlay profiles, your history and your Twitch connection are now protected like your settings. If their file is damaged, MemeOver restores its last copy at the next launch and tells you. Clearing the history or disconnecting Twitch also erases it from the copy.
- App/site (1.24.28): a damaged settings file, for example after a power cut, no longer resets the app without a word. MemeOver keeps a copy of your settings after each save, restores it at the next launch and tells you. Without a copy, it says that it starts from the default settings. The damaged file is kept next to the new one.
- Bot (1.10.1): after `/memeover rotate`, the server always has 48 hours to paste the new code. When its overlays had stayed connected for two days or more, its setup could be deleted within the hour.
- Bot (1.10.1): `/memeover setup` no longer accepts a category or a forum. MemeOver confirmed the choice, then stopped showing every meme of the server. If this happened to you, run `/memeover setup` without a channel to watch all of them again.
- Bot (1.10.1): words on separate lines of a Discord message are no longer stuck together on the overlay.

## [1.24.27]

### Changed

- Bot (1.8.14): when many overlays connect to or leave the same server together, such as after a bot restart, send the number of connected overlays at most every 250 ms instead of once per overlay. Bots with around 1,000 overlays on one server recover much faster; a single arrival or departure is still reported immediately.
- Bot (1.8.17): large GIF links from imgur and GIPHY play from their much lighter MP4 version, so they start sooner, above all on slow connections. Transparent GIFs, small ones and other sites are unchanged. A GIF link that Discord also previews as a video no longer plays twice. Self-hosted bots can set `GIF_VIDEO_LOOKUP=false` to turn this off.
- Bot (1.8.18) and App/site (1.24.14): large PNG and JPEG images appear much faster, above all on a slow connection. The overlay, the browser source and the history load a copy sized for your screen instead of the original file, which can weigh several megabytes. They fall back to the original if Discord does not provide that copy, and stop asking for copies for ten minutes. Both the bot and the app need to be up to date. If you host the bot, `RESIZED_IMAGES=false` turns this off for every connected overlay.
- App/site (1.24.19): GIFs and animated stickers in the Dashboard history stop on their first frame while another app has the focus, and play again as soon as you return to MemeOver. Settings left open beside a game no longer use processor time to animate them.
- App/site (1.24.20): with the optional Twitch alerts, gifting several subscriptions at once now shows one alert with the gifter and the number of gifts, instead of that alert followed by one for each of the first recipients. Memes sent during a gift bomb reach the screen sooner. A single gift keeps its own alert.
- App/site (1.24.20): the optional Twitch integration stays connected when Twitch does not answer the hourly account check, and repeats the check a minute later. It used to reconnect and miss the events sent in the meantime.
- App/site (1.24.21): when you are signed in with Discord, the Dashboard shows your server's name as soon as you come back to it, instead of a grey placeholder until the server list loads. The list is still checked at every visit and corrects the name.
- App/site (1.24.22): the card shown for a sound takes less work to draw, mostly in browser sources without hardware acceleration. It looks the same.
- Bot (1.8.3): show reactions to older messages without first asking Discord for the message. They reach the overlay sooner, and also appear when the bot cannot read the channel's message history.
- App/site (1.24.16): while a meme shows in the browser source, skipping it, clearing the queue, muting its author or changing the display now takes effect within about a quarter of a second instead of up to one second. Skips and clears made in quick succession still all count.

### Fixed

- App/site (1.24.5): on a slow computer, the scroll gesture that moves the preview beside the settings no longer also scrolls the settings away.
- Bot (1.8.13): keep a server’s registration for 48 hours after its last overlay leaves, even when only one MemeOver install uses it. People using MemeOver alone used to lose their setup soon after closing the app.
- Bot (1.8.12): wait five minutes after a restart before removing inactive servers, so a server whose overlay is reconnecting keeps its registration.
- Bot (1.8.15): start showing memes during a Discord incident. A failed slash command registration is retried in the background instead of restarting the bot in a loop, and one unavailable server delays the others by about 2 seconds instead of 15 when the bot starts.
- Bot (1.8.16): keep showing memes after a lost Discord connection when the address Discord gave for reconnecting stays unreachable. After about 10 seconds the bot goes back to Discord's main address, which can still send the messages missed in between.
- Bot (1.8.19): removing the bot from one Discord server while its disk is full no longer restarts the bot and disconnects the overlays of every other server. The failed removal is logged, and the server's settings are deleted later by the 48-hour cleanup, once its overlays are gone.
- App/site (1.24.15): the browser source no longer stays blank the first time OBS loads it after MemeOver starts. Some of its files could wait forever, until the source was refreshed.
- App/site (1.24.17): the overlay and the browser source now notice when the network drops their connection to the bot without closing it, for example after a VPN or Wi-Fi change or a router restart. They reconnect within about 50 seconds instead of showing Connected while missing every meme, and retry about a second after the computer gets its network back.
- App/site (1.24.18): with “Sync with media duration” on, a video or sound whose download stops midway no longer blocks the next memes for up to 10 minutes. The overlay and the browser source move on after 25 seconds without any data. A slow download that still progresses plays to its end.
- App/site (1.24.23): skipping several memes in quick succession now removes one meme per press on the desktop overlay, even while the previous one is still leaving, so it ends on the same meme as the browser source. The same goes for quick `/memeover skip` commands.
- App/site (1.24.25): on a slow connection, a heavy video plays during its time on screen instead of staying a still, silent image until it leaves. It can pause for a moment while the rest downloads. This applies to the Windows app and to OBS when Sync with media duration is off.

## [1.24.2]

### Changed

- App/site (1.24.2), bot (1.8.2): update JavaScript and Rust dependencies.

### Security

- App/site (1.24.2): update `serde_json` to 1.0.157, which fixes three published vulnerabilities in the desktop app.
- App/site (1.24.2), bot (1.8.2): read pasted setup codes in linear time, so a very long run of spaces can no longer slow the parser down.

## [1.24.1]

### Added

- App/site (1.24.0): applying an overlay profile keeps the display it replaces under Automatic backups, in Overlay profiles. The last three stay there and can be restored in one click. No backup is made when a profile already holds that display.
- App/site (1.23.0): customize every part of the overlay from the Overlay tab: large name or badge; size, color, outline and capitals of the name; size of the avatar, its ring and its glow, each with its own color; caption visibility, outline and capitals; media corner radius; entrance type, duration and starting size, exit duration and name wave. The settings also apply to text messages, sounds, stickers and the browser source. The preview uses the overlay's own component and replays the animation when one of its settings changes.
- App/site (1.22.0): move and resize overlay elements directly in the preview, fine-tune lettering and try local samples on your screen before saving. One click starts the screen test from the page or the editor, and it follows unsaved settings. Save, or Ctrl+S / ⌘S, works from the editor without closing it. Messages without media keep their lettering but ignore the offsets set around a media. The preview spans the page at the top of the Overlay tab, then snaps beside the settings when you scroll. A button in its heading does the same. The connection tabs now slide between methods and explain when a previous Discord session belongs to the old official bot address.

### Changed

- App/site (1.24.1): the overlay editor opens from the Edit button under the preview, or by clicking an element of the preview, which grows into the editor and shrinks back when you close it. Its controls explain themselves on hover and keyboard focus, with plainer names.
- App/site (1.24.0): MemeOver Classic is now a fixed profile, like the Surprise effect. The former display it could hold moves to your own profiles, as Before the Surprise effect, where you can apply, export or delete it.
- App/site (1.23.0): the media now bursts out in every style, including existing classic displays; choose Bounce to get the former entrance back. The Surprise effect and MemeOver Classic only fill in the settings, and applying a profile can be undone. Displays, profiles, exports and source links keep their look, and the Surprise details customized in 1.18 to 1.20 come back when updating straight from those versions. Opacity now also applies to the author badge and caption of classic displays.

### Fixed

- App/site (1.24.1): elements moved in the overlay editor stay attached to the media, so a caption placed below it stays below an image, a GIF or a video of any shape. Moving or resizing the media carries everything around it. Captions are centered on the media in every corner of the screen. The same placement works in OBS 30. Offsets set with a 1.22 to 1.24.0 draft are converted; check them once.
- App/site (1.24.1): replacing the content of Before the Surprise effect no longer hides that profile, outlines of converted classic displays keep their thickness, and a Discord sign-in left unfinished can be started again without restarting MemeOver.
- App/site (1.23.0): text outlines no longer cover the letters in OBS 30 and earlier.

## [1.21.0]

### Changed

- App/site (1.21.0): the Surprise effect is now a built-in overlay profile, listed with MemeOver Classic in Overlay profiles and in the browser source's profile menu. The usual size, position, text, background and opacity settings adjust it. Its switch and separate customization panel are gone: existing custom ring, glow, timing and hidden name, avatar or caption choices are dropped, and the caption size is converted to the regular text size. Switching to Surprise saves the current classic display, which MemeOver Classic restores in full.

### Fixed

- App/site (1.21.0): Media size now limits the width as well as the height with the Surprise effect, so a media keeps the same size in both styles and small GIFs are no longer enlarged. Opacity also applies to the name, avatar and caption.

## [1.20.2]

### Fixed

- App/site (1.20.2): keep the Playback Dock pinned to the bottom of narrow Settings windows, in a more compact layout that toasts and the floating preview stay clear of, and show “Overlay ready” in green.

## [1.20.0]

### Added

- App/site (1.20.0): add optional global keyboard shortcuts for playback and overlay actions. They work in other apps and in game, even when Settings is closed, and stay on this computer. Set them from Settings or the Playback Dock. On Linux, they need an X11 session.

## [1.19.0]

### Added

- Bot (1.8.0): add the `/memeover skip` slash command and `skip_current` WebSocket feature so any server member can ask connected overlays running MemeOver 1.19+ to skip the current media. Discord confirms sending the request.
- App/site (1.19.0): add a persistent Playback Dock across Settings tabs with local pause/resume, skip, queue preview popover with per-item removal and clear queue, handle server `SKIP_CURRENT` events, and add Skip/Clear queue actions to the system tray menu.

## [1.18.0]

### Added

- App/site (1.18.0): add the customizable Surprise overlay style (animated name wave, portrait ring, outlined caption and zoom entrance) enabled by default on fresh installs, while preserving existing layouts in a “MemeOver Classic” backup profile with an opt-in switch banner.

## [1.17.18]

### Changed

- App/site (1.17.18): polish settings motion, shared UI micro-interactions, tab transitions and card icons across Settings windows.

## [1.17.17]

### Changed

- App/site (1.17.17): destroy the Settings WebView on close to reduce idle memory, move background desktop services to the persistent overlay, and remove Framer Motion from the overlay and browser-source bundles.

## [1.17.16]

### Changed

- App/site (1.17.16), bot (1.7.13): update dependencies and tooling (TypeScript 7.1, Biome 2.6.11, Astro 7.5, Tauri 2.13.1, Elysia 2 RC.10, Effect 4.2.1, ui-sdk beta.26 and Framer Motion 15).

## [1.17.15]

### Changed

- App/site (1.17.15): follow shorter setup instructions in English and French, see more overlay controls at once, and try the interactive preview on the Discord LiveChat page.

## [1.17.14]

### Changed

- App/site (1.17.14): reduce repeated overlay work while reactions and media are on screen.
- Bot (1.7.12): reduce repeated URL parsing when messages combine media previews and direct links.

### Fixed

- Bot (1.7.11): broadcast a Discord media preview once when the pasted Discord CDN link in the message text has expired and Discord refreshes its signed embed URL.

## [1.17.13]

### Changed

- App/site (1.17.13), bot (1.7.10): replace the plain-text Discord sign-in return page with a branded MemeOver page that updates with the final sign-in outcome, bring MemeOver back to the foreground on return and render matching HTML error pages when a browser hits a failed callback link.

## [1.17.12]

### Fixed

- App/site (1.17.12): fix a startup crash on Linux under Wayland and X11 while keeping the desktop overlay click-through.

## [1.17.11]

### Changed

- App/site (1.17.11), bot (1.7.9): switch the official MemeOver bot address to `wss://bot.memeover.app/ws` and automatically rewrite saved settings, pasted setup codes, Discord login responses and browser source links that still reference `wss://bot-memeover.simonhazard.com/ws`.
- App/site (1.17.8): bundle only the active release’s Memo mascot variant in desktop builds so unused SVG variants are excluded from the app package.
- App/site (1.17.7): no behavior change. Split the Tauri desktop bootstrap into dedicated overlay, settings window and tray modules.
- App/site (1.17.6), bot (1.7.5): move the MemeOver website and its links in the desktop app and Discord to memeover.app. Existing website links redirect to the same pages.
- App/site (1.17.5): use ui-sdk for interactive controls. App notifications appear in the bottom-right corner.

### Fixed

- Bot (1.7.6): compare overlay and metrics tokens by UTF-8 byte length so non-ASCII tokens return a normal rejection instead of an internal error, contain transient SQLite activity write failures during `JOIN`, and drop sockets whose `JOIN_ACK` or `GUILD_STATE` cannot be delivered.
- App/site (1.17.5): prevent flashes when closing a dialog during its entrance, keep connection notifications inside the overlay, and keep the queue count next to Skip in narrow settings windows.

## [1.17.4]

### Changed

- App/site (1.17.4): update the desktop runtime to Tauri 2.13. Building from source requires Rust 1.94 or newer. The Server tab offers Bun 1.4.5 when the installed version is older.
- Bot (1.7.4): update to Bun 1.4.5 and Elysia 2 RC. Connected overlays receive the shutdown notice and a normal WebSocket close when the bot stops. Source installations require Bun 1.4.5 or newer.

## [1.17.2]

### Fixed

- App/site (1.17.2): use a new image URL for the Memo link preview so sharing services can fetch the refreshed banner.

## [1.17.1]

### Fixed

- App/site (1.17.1): show Memo’s frameless mascot variants next to the server name.
- App/site (1.17.1): place the red Unlink Discord button inside the With Discord tab.

## [1.17.0]

### Added

- App/site (1.17.0): discover a different style of Memo on the Dashboard with each major or minor release.
- App/site (1.17.0): unlink your Discord account directly from the Dashboard while keeping your saved overlay connection.

### Fixed

- App/site (1.17.0): keep acknowledged release notes dismissed across app restarts and show new notes after an update when available.
- App/site (1.17.0): show a placeholder while the Dashboard loads the server name and a short label when a name is unavailable.

## [1.16.0]

### Added

- App/site (1.16.0): try a Memo sample on your desktop using your saved overlay settings, or try an image, message and reaction on the website. Desktop samples stay out of history and are unavailable in Stream only mode.

### Changed

- App/site (1.16.0): introduce Memo as the MemeOver mascot, refresh the app icons and bilingual website, and redesign the Dashboard and Overlay settings around the connection card, history reel and live settings preview.
- Bot (1.7.2): use the shared expiration timestamp to check whether Discord media can still be displayed.

### Fixed

- App (1.16.0): keep overlay placement controls clickable in narrow windows and preserve the existing launch-at-login setting when updating to the new macOS app name.

## [1.15.1]

### Changed

- App/site (1.15.1), bot (1.7.1): simplify internal handling of setup codes, release notes and overlay connections, with regression tests for each.

## [1.15.0]

### Added

- App/site (1.15.0): see a summary of new features after a major or minor update, and reopen it from Settings.

### Changed

- App/site (1.15.0): show local history below the connection summary on the Dashboard. Open Settings to manage history, hidden authors and launch at startup. Use Change to edit the connection, and turn on Expert mode in the Setup code tab to enter server details manually.

### Fixed

- App/site (1.15.0): keep the setup code in focus when Discord availability arrives during entry. Reject bot addresses containing a URL fragment before saving.

## [1.14.0]

### Added

- Bot (1.7.0): offer optional Discord sign-in on the official bot so the app can list mutual servers and retrieve a ready server’s overlay settings after checking membership. Self-hosted bots continue to use setup codes or manual entry.
- App/site (1.14.0): choose a server on the official MemeOver bot by signing in with Discord in the dashboard or first-run setup. Classic connection still accepts setup codes and self-hosted server details.

## [1.13.5]

### Changed

- App/site (1.13.5), bot (1.6.32): no behavior change. The media CDN host allowlist (Tenor, Giphy, KLIPY, Imgur) now lives once in `@memeover/shared` and both the bot's Discord admission and the app's Twitch chat media read the same set, and URL parsing guards share one `tryParseUrl` helper. Characterization tests pin the exact host sets and admission behavior.

## [1.13.4]

### Changed

- App/site (1.13.4): no behavior change. Profile names keep the exact same trim and 48-character cap when saving, importing or restoring profiles; the rule now lives in one shared helper pinned by characterization tests.

## [1.13.3]

### Changed

- App/site (1.13.3), bot (1.6.31): update dependencies to the latest compatible patch and minor versions (including React 19.3, Vite 8.4, Astro 7.4, Tauri 2.12.7, discord.js 14.28, Biome 2.6 and Effect 4.1.6), with no breaking change for the APIs in use.

## [1.13.0]

### Added

- App/site (1.13.0): set up Twitch Channel Points in the Stream tab before enabling Twitch events. Open your channel’s reward settings, create a custom reward with required text input, refresh the list and select it. Viewers can spend points to show text or a supported media link on the desktop overlay.

## [1.12.0]

### Added

- App/site (1.12.0): add an optional alpha Twitch integration for the desktop overlay, with role-gated media and text commands, floating emotes, channel-point redemptions and subscription, raid and cheer alerts. The Stream tab warns before connecting or enabling events that the integration may change or be removed at any time. Deleted messages and timed-out viewers are purged; Twitch content stays out of history. Twitch events are not yet relayed to the browser source.

## [1.11.0]

### Added

- App/site (1.11.0): browser sources created with Current settings follow desktop display changes automatically. Replace an older source link once to enable live updates. Saved and default profiles keep their chosen appearance.

### Changed

- Bot (1.6.27): run registration cleanup immediately, then one hour after each pass completes, in a cancellable background job. Preserve the 48-hour rules, notice fallbacks, activity/token rechecks, protection from overlapping passes and scheduled failure logging with a later retry.
- Bot (1.6.26): release owned resources in order when startup fails as well as on shutdown: notify clients, flush registrations, destroy Discord, stop the server, then dispose background tasks. Keep the eight-second shutdown deadline for both paths.
- Bot (1.6.25): mask configuration tokens in string and JSON representations while keeping existing log privacy protections. Validate WS_PORT as an integer from 1 to 65535, rejecting malformed values such as 3001x and fractional ports; missing or empty optional values keep their defaults.
- Bot (1.6.24): cancel WebSocket heartbeat jobs with their connection or runtime. Send the next PING 30 seconds after PONG, with a 10-second response deadline; close rejected sends while preserving queued backpressure and session cleanup.
- Bot (1.6.23): own guild pause timers in one disposable runtime and test their deadlines with a virtual clock. Preserve pause commands, expiry write-failure protection and the shared indefinite pause value.

## [1.10.14]

### Fixed

- App/site (1.10.14): name KLIPY among the third parties MemeOver is not affiliated with on the legal pages.

### Security

- App/site (1.10.12): restrict the local browser source to its own page and non-HTML files, accept only GET and HEAD addressed to 127.0.0.1 or localhost on its port, and keep settings pages and live moderation state off other paths. Existing links using these loopback hosts continue to work.

## [1.10.11]

### Fixed

- App/site (1.10.11): replace invalid display positions and on/off values with their defaults when loading settings, importing profiles or reading browser-source links. Preserve valid choices and ignore unknown media types.

## [1.10.10]

### Changed

- Bot (1.6.20): ship only production dependencies in the Docker image and allow the published port to bind to the local machine with WS_BIND_ADDRESS=127.0.0.1.

### Fixed

- Bot (1.6.19): contain registry write failures during disconnect, pause expiry and scheduled cleanup so a temporary storage error does not leave stale clients or stop the bot.
- App/site (1.10.9): an invalid bot URL no longer crashes the overlay, and changing the guild reconnects with the new credentials immediately.

### Security

- App/site (1.10.10): restrict the overlay to the two app commands it uses; self-hosted bot management, updates and browser source controls are reserved to the settings window.

## [1.10.6]

### Fixed

- App/site (1.10.6): the browser source's liveness check reads a bounded response within one second, so a different program on its port cannot keep the Stream tab waiting.

## [1.10.5]

### Fixed

- App/site (1.10.5): serialize start, stop, restart and shutdown of the app-managed bot so overlapping actions cannot leave a second process running that Stop cannot reach.

## [1.10.4]

### Fixed

- App/site (1.10.4): with media-duration sync enabled, stalled video and audio no longer block the queue indefinitely. Media that never starts uses the normal display duration after the safety delay; playback is capped at ten minutes if it never ends.
- Bot (1.6.16): detect dropped overlay WebSocket messages from the runtime result and close the stale connection immediately so the app can reconnect. Messages queued under backpressure keep their connection.
- Bot (1.6.15): apply the media host allowlist and expiry checks to Discord embeds too, and require HTTPS on the default port. Unsupported previews no longer occupy an empty overlay slot.

## [1.10.2]

### Fixed

- Bot (1.6.13): omit failed Discord request bodies from error logs so rejected setup, token and rotation replies cannot write their credentials to the logs. Bound deep or circular error metadata without returning unfiltered payloads.

## [1.10.1]

### Changed

- App/site (1.10.1): separate browser-safe settings and playback state from native window initialization, share the localized homepage composition, and remove unused internal configuration options without changing the display or saved settings.
- Bot (1.6.11): group command definitions with permissions and dispatch, protect persisted guild settings from accidental mutation through returned objects, and centralize disconnected-client cleanup so failed sends update room membership and presence consistently and close the socket, letting the overlay reconnect.

### Fixed

- Bot (1.6.11): ignore `LEAVE` from a socket that never joined the guild, so an unauthenticated connection can no longer refresh another server's inactivity timestamp, and scope `/memeover secret` duplicate detection to the server so one server cannot block the same meme in another for 60 seconds.

## [1.10.0]

### Added

- App/site (1.10.0): choose whether memes play on both the desktop and stream or only on the stream. Stream-only hides desktop media, text, reactions and sound immediately, with no desktop fallback when the source is unavailable. Disabling the source restores desktop playback and keeps the destination for its next activation; the desktop mute stays independent. In stream-only mode, history records nothing and the History tab disables Replay and says why.
- App/site (1.10.0): add an opt-in browser source to the Stream tab. When enabled, MemeOver serves a page on 127.0.0.1 only (port 4466 by default) that streaming software can load to show memes over any scene, game capture included, with its own sound when the software supports it. The copied link carries the server credentials and display profile after `#`, so they never reach the local server; disabling the source or changing its port takes effect after a restart. The link shares the desktop's install id so the bot counts one streamer, and never shows connection notifications on stream. It remembers the size of the overlay's screen, so text and borders keep their desktop proportions at any source resolution. Skipping a meme, clearing the queue, muting an author and the anonymous-meme choice reach a loaded source within a couple of seconds; display and connection changes need a new link. The Stream tab shows whether a source is connected, its link refused or its sound blocked, and a source that cannot start is retried and announced on the desktop overlay. Preview aids fade after 15 seconds, so software refusing autoplay does not keep them on stream. A loaded source stops within a few seconds when MemeOver closes and resumes on its own once MemeOver serves the page again. Add a switch muting the desktop overlay's sound, in the Stream tab and the tray menu, so streamers do not hear memes twice. The link also carries the app's language, so the source's preview aids match it.

### Fixed

- App/site (1.10.0): keep Skip available while a browser source is loaded, even when the desktop overlay is empty or closed. Preserve repeated skip commands and their order with queue clears when several actions arrive in one check; repeated checks do not replay them. A source that missed more than the retained 64 actions discards stale playback instead of guessing the missing commands.
- App/site (1.10.0): apply the media volume setting to audio files, which always played at full volume.

## [1.9.0]

### Added

- App/site (1.9.0): add a beta Stream tab to the settings that lists the known picture and sound problems when streaming MemeOver, with a few ideas that name no third-party product. The tab may change or disappear at any time. The overlay window now uses its own Windows class (`MemeOverOverlay`) and keeps its title "MemeOver Overlay". An existing OBS source that matches the overlay by type must reselect the window; matching by title or executable is unaffected. Tighten the settings tabs so the sixth one fits at the 800 px minimum width in French.

## [1.8.9]

### Changed

- App/site (1.8.9): slide a single active-tab pill between settings tabs instead of switching the highlight instantly. The pill keeps the neo-brutalist border and offset shadow, uses a 0.3 s spring and becomes an instant swap when reduced motion is requested. The active tab is announced with `aria-current="page"`.

## [1.8.8]

### Changed

- App/site (1.8.7): export shared UI sources directly, remove their unused build configuration and keep the upstream shadcn stylesheet through an updated build dependency.

### Fixed

- App/site (1.8.8): clear a connection field's validation error as soon as its value is corrected. The error previously disappeared only on blur, moving "Save & connect" between mouse press and release so the click could be lost. Retry WebKit browser tests once in CI after intermittent Linux WebKit page freezes.
- App/site (1.8.7), bot (1.6.9): update vulnerable transitive dependencies, including Zod, Vite and HTTP/image tooling, while removing obsolete dependency pins.
- Bot (1.6.8): handle Discord client and reaction errors without an unhandled event, close the Discord connection during shutdown before Docker's stop timeout, and report a permanent Discord gateway closure (invalid token or intents) as an error with a 503 `/health`. Record applied administrative changes, including confirmed token rotations and removals, even when Discord rejects the reply.

## [1.8.6]

### Changed

- App (1.8.6): restrict overlay permissions to its window, reduce unused overlay dependencies, and cache Bun/Git availability for 30 seconds while refreshing probes after installation attempts.

### Fixed

- App (1.8.6): preserve concurrent settings edits, validate saved numeric values and colours, and retry overlay connections with increasing delays while showing one error toast per outage.

## [1.8.5]

### Fixed

- App (1.8.5): bundle Sonner's stylesheet so overlay connection toasts keep their corner position and 300 px width in release builds. The overlay's inline first-paint style made Tauri add a CSP nonce, which blocked Sonner's runtime style injection and left toasts full-width at the top of the screen.

## [1.8.4]

### Changed

- Bot (1.6.6): exclude local certificates and backups from Docker build contexts, and document manual source updates with revision checks, Discord/overlay verification and persistent-volume safeguards.

## [1.8.3]

### Fixed

- App (1.8.3): install dependencies and start app-managed bots with the exact validated Bun executable when several Bun installations coexist. Keep nested bot commands on the selected runtime.

## [1.8.2]

### Fixed

- App/site (1.8.2): wait for successful main CI before preparing draft app releases, and build and tag the exact commit validated by that CI.

## [1.8.1]

### Changed

- App/site (1.8.1), bot (1.6.5): consolidate CI into one workflow with fast checks, path-filtered app builds/browser tests, Rust checks, Astro checks/site builds, and an aggregate `status` gate that requires every selected job to succeed. Ignore workspace version-only lockfile changes when selecting expensive jobs; keep real dependency changes fully checked. Restrict Cloudflare previews to internal PRs, excluding forks and Dependabot. Pin Bun in these workflows to the repository version, limit app bundling to new versions on main, and rename the site deployment workflows.
- App/site (1.8.1), bot (1.6.5): validate bot Docker builds before merging, pin the bot image and remaining CI workflow to Bun 1.4.2, exclude private files and generated artifacts from Docker contexts, check product/workspace versions before releases, and build Linux releases on Ubuntu 22.04.
- App/site (1.8.1), bot (1.6.5): migrate workflow actions to Node 24, pin Ubuntu CI runners to 24.04, and replace the duplicate Bot CI workflow with GHCR publication after the main CI status succeeds.
- Bot (1.6.4): extend both disconnected-server cleanup thresholds from 24 to 48 hours. Explain configuration deletion and the single-client rule in cleanup notices and retention documentation.
- Bot (1.6.3): cap the message cache at 25 messages per channel and sweep messages older than 30 minutes every 5 minutes. Ignore embed updates without a cached previous message to avoid replaying old media.

### Fixed

- App (1.8.1): require stable Bun 1.4.2 or newer for app-managed bots, offer the pinned installer when the installed runtime is unsupported, and keep compatible newer versions.
- Bot (1.6.4): delete a server's configuration and revoke overlay sessions when the bot is removed from Discord. Preserve configurations when an overlay reconnects, recent activity is recorded or setup is replaced while a cleanup notice is being sent.
- Bot (1.6.3): filter reactions before calling Discord, then recheck the watched channel, pause and bot-source settings after the response. Limit Discord fetches and outgoing reactions independently to 10 per guild per second so delayed responses cannot flood the overlay.

## [1.8.0]

### Added

- Show a short notification on the overlay when another user connects to the same server. Connection notifications are enabled by default and can be turned off or placed in any of the four corners from display settings and profiles.
- Adjust connection notification duration from 1 to 30 seconds (4 seconds by default), save it in display profiles, and choose the notification corner from a menu.
- Ignore the initial member count, departures and repeated counts so opening or reconnecting the app does not announce existing users. Hide connection toasts when the overlay is closed or notifications are disabled.

### Fixed

- Keep connection notifications in sync with the app's language and light/dark theme across windows, including a notification already on screen. Without a saved theme, follow the system theme. Stop synchronizing closed windows.
- The bot (1.6.1) counts distinct app installs, so replacing a connection does not count the same app twice while its previous connection is still closing. A new arrival immediately after another user's departure is still announced; a reconnect after a full disconnect may also be announced.

## [1.7.1]

### Changed

- Remove the admin pause banner from the overlay. Pause status remains visible in settings.

## [1.7.0]

### Added

- Add privileged `/memeover pause` and `/memeover resume` commands.
- Save timed pauses, restore timers after restart and keep overlays informed of the server's pause status.
- Clear pending media during a pause while allowing the visible item to finish.
- Keep history replays playable during a pause; new Discord activity is ignored.

## [1.6.6]

### Fixed

- Cover the full monitor with the overlay, including the taskbar or menu bar area, and restore its size when reopened on Windows. Remove the unwanted thin border and rounded corners around the Windows overlay.
- Fit the overlay to its monitor again within two seconds after a resolution or scaling change, or after its monitor is disconnected.
- Keep the author badge on screen for tall media: the media height now leaves room for the badge, background and caption, which previously pushed the badge off the top edge at bottom positions.
- Restore keyboard navigation for position, text position, preview format, language and media type options: the up and down arrows move between options again, and tabbing into a single-choice group focuses the selected option.
- Keep Enter from saving the overlay form while a slider is focused, as before the 1.6.2 migration.
- Replace the hold-to-confirm buttons (delete a profile, clear the history from History or About) with a confirmation dialog. Some keyboard, screen reader and voice control users could not confirm by holding a key. The confirmation focuses Cancel first, closes with Escape and ignores clicks outside it.
- Give the member count badge a screen-reader description of its state; its visible parts were hidden from assistive technology.
- Show replays of muted authors and hidden anonymous memes. History confirmed these replays, but the overlay dropped them.
- Stop accepting the self-hosted server's placeholder public address for installation, progress and friend codes, which pointed friends to the unreachable `YOUR_PUBLIC_IP` host.
- Translate every tray menu entry, including Hide, from startup instead of only after changing the language.
- Announce the selected text color, the custom color value and why an expired replay is unavailable to screen readers.

### Changed

- Keep the overlay on top without showing a redundant permission error.
- Give every dialog the same MemeOver look: strong frame, display font titles, a lightly blurred backdrop, and no zoom or fade under reduced motion.
- Use formal French ("vous") in the unsaved changes dialog, like the rest of the interface.
- Remove 18 unused interface translations.

## [1.6.5]

### Fixed

- Keep author badges visible if their entrance animation is interrupted or disabled.

### Changed

- Keep confetti, pop and firework reactions working with custom fade timings. Built-in reaction effects keep their existing appearance.

## [1.6.4]

### Added

- Automatic updates: new releases download in the background and apply on the next launch (on quit for Windows), with a toggle and a restart-now action in About.

### Fixed

- Preserve newer display settings when applying older overlay profiles.
- Avoid grouping all anonymous senders under the per-author queue limit.
- Allow revoked sessions to reconnect after changing the bot URL.
- Hide the settings window when its close request receives no response.

### Changed

- Update bundled software and require Bun 1.4.2 to run the bot.

## [1.6.3]

### Fixed

- Center the author badge above content and keep it outside the configurable media background; remove its outer halo.
- Restore pointer and keyboard interactions for all overlay settings sliders.
- Remove the duplicate arrow from selection menus and label slider and switch controls for assistive technology.
- Show errors when profile creation, replacement or import fails, and allow retrying the same import file.
- Keep the first-configuration wizard open through its final step and report failed connection saves and screen changes.

### Changed

- Restore the slight lift and stronger offset shadow on button hover, with a stationary reduced-motion variant.

## [1.6.2]

### Changed

- Rebuild the shared controls and adapt the settings interface.
- Harmonize switches, inputs, profile actions and connection buttons with the neo-brutalist design.
- Refresh the display font and improve reduced-motion transitions for settings controls.
- Translate position and color controls, preview summaries and French interface labels.
- Identify site deployments by the published app release and queue production deployments without interrupting an active run.

### Fixed

- Show localized connection errors for unknown servers and invalid tokens, with a generic fallback for unknown errors.
- Add localized titles and technical details to local server operation errors.

## [1.6.1]

### Fixed

- Restore the history settings page by providing tooltip context to all settings routes.
- Refresh the production website from protected main after app releases instead of deploying from a rejected release tag.

## [1.6.0]

### Added

- Hide selected authors and anonymous messages locally.
- Limit pending media per author with profile-aware settings.
- Extract and test overlay message routing and display decisions.

### Fixed

- Revoke active overlay sessions immediately after token rotation or server removal.
- Regenerate replay IDs, prevent replay duplication in history and purge expired Discord media.

## [1.5.1]

### Changed

- Refresh English and French website content and add command, self-hosting and changelog pages.
- Share the minimal Discord invite permission helper.
- Resolve published downloads from GitHub with a safe offline fallback.
- Improve navigation accessibility and reduced-motion behavior.

## [1.5.0]

### Added

- Add shared motion tokens and reduced-motion paths.
- Improve author badges and captions while preserving the media entrance.
- Add hold-to-confirm profile deletion, copy feedback, animated counters and profile lists.

### Changed

- Keep settings transitions focused and improve position and theme previews.

## [1.4.5]

### Added

- Isolate test configuration and registry data, and run mocked suites in separate processes.
- Add characterization tests and CI gates for Bun, Rust and Astro.

### Changed

- Refresh vendored agent skills and document contributor workflows.
- Add project skills and Claude hooks for protected paths, formatting and type checks.
- Backfill release notes for existing versions 1.2.0 through 1.4.4.

## [1.4.4]

### Fixed

- Render Discord video-backed GIFs and KLIPY GIF media correctly.

## [1.4.3]

### Added

- Respect reduced motion for media, reactions, the audio equalizer and onboarding.
- Limit reaction bursts with a complexity budget.

### Changed

- Make routine settings motion calmer and tooltips quicker.
- Simplify the update dialog's information sequence.

## [1.4.2]

### Fixed

- Open the canonical privacy and legal page from the app.
- Start login sessions in the tray, keeping settings hidden until requested.
- Restore and focus settings from the tray, including on macOS.
- Refresh existing startup registrations with the background launch flag.

## [1.4.1]

### Fixed

- Explain the missing Discord Message Content Intent when the self-hosted bot fails to start.

## [1.4.0]

Released without an `app-v1.4.0` Git tag.

### Added

- Create a self-hosted bot from a guided Server settings tab.
- Install, start, stop and restart the bot with live redacted logs and health checks.
- Import the host's connection code and generate a code to share with friends.

### Changed

- Keep installation work off the interface thread and stop the managed bot on app exit.

## [1.3.0]

### Added

- Manage bot and application messages with `/memeover bots`.
- Show the server's bot/app source policy in connection replies.
- Localize source-management commands and responses in English and French.

## [1.2.0]

### Changed

- Use Discord Components V2 panels for connection responses.
- Confirm token rotation and server removal through action buttons.
- Refresh localized confirmations and help descriptions.

## [1.1.0]

### Added

- Add the one-paste `memeover://setup` connection code flow.
- Add floating Discord reactions, anonymous `/memeover secret` sends, and `/memeover status`.
- Add autostart support, multi-client activity tracking, and inactive guild cleanup.

### Changed

- Default new installs to the hosted MemeOver WebSocket endpoint while keeping self-hosting in expert mode.
- Refresh README documentation, development scripts, and bot deployment notes.
- Move bot replies to Discord Components V2 and add confirmations for `/memeover rotate` and `/memeover remove`.
- Stop tracking generated Astro `.astro` files.

## [1.0.0]

### Changed

- Release MemeOver as a stable 1.0 desktop app and website.
- Refresh product copy around the core MemeOver features.
- Remove old launch wording from the app and website.
- Update package and Tauri versions for the 1.0 release.

## [0.5.0]

### Changed

- Discord bot refacto in Bun

## [0.4.0]

### Changed

- Let the code visible until the user is connected :fire:
- Start the timeout when the video or the audio is playing :100:

### Added

- Handle audio attachment :sound:
- Add text to onboard users :tada:

### Fixed

- Delete link for the embed attachments :heavy_check_mark:

## [0.3.1]

### Added

- Add a tray icon :100:

## [0.3.0]

### Changed

- Better stability between you and the bot :rocket:
- Add a tray icon, still work in progress, let me cook :eyes:

### Added

- Use react-use-websocket (heartbeat, reconnect)
- Add TrayIcon
- Delete closed connection from the map
