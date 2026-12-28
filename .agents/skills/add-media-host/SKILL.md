---
name: add-media-host
description: Add a supported MemeOver media host consistently across bot validation, extraction and app CSP.
---

# add-media-host

1. Read [AGENTS.md](../../../AGENTS.md) and verify the real media delivery host from official provider documentation.

2. Add the exact direct-media hostnames to `MEDIA_CDN_HOSTS` in `shared/src/media-hosts.ts`, which both the bot allowlist and Twitch chat read. Keep `bot/src/media/allowlist.ts` for domains only the bot accepts, such as `tenor.com`. Update `img-src` and `media-src` in `app/src-tauri/tauri.conf.json`.

3. Update `bot/src/media/extractor.ts` and its tests; cover lookalike hosts, actual media forms and expiry where applicable.

4. A host in the shared list is also accepted from Twitch chat. Exercise its URL validation and CSP parity in `app/src/shared/twitch/media-url.test.ts`. Update the exact host lists in `media-url.characterization.test.ts` beside it and in `bot/src/media/allowlist.characterization.test.ts`.

5. Run extraction, host-validation and app-build gates. Record CORS observations separately from physical WebView playback proof.
