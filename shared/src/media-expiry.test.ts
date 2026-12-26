import { expect, test } from "bun:test";
import { isCdnUrlExpired } from "./media-expiry";

for (const [url, expired] of [["https://cdn.discordapp.com/a?ex=3e8", false]] as const)
	test(`expiry ${url}`, () => expect(isCdnUrlExpired(url, 1000000)).toBe(expired));
