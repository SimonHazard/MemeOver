import { describe, expect, test } from "bun:test";
import { decideWhatsNew, parseReleaseLine, releaseKeysBetween } from "./whats-new";

describe("parseReleaseLine", () => {
	test("reads major and minor, ignoring patch, prefix and pre-release", () => {
		expect(parseReleaseLine("1.14.2")).toEqual([1, 14]);
		expect(parseReleaseLine("v2.0.0-beta.1")).toEqual([2, 0]);
		expect(parseReleaseLine("1.14")).toEqual([1, 14]);
		expect(parseReleaseLine("garbage")).toBeNull();
	});
});

describe("decideWhatsNew", () => {
	test("a minor or major bump opens the dialog from the seen version", () => {
		expect(decideWhatsNew("1.14.0", "1.13.5", true)).toEqual({ show: true, since: "1.13.5" });
		expect(decideWhatsNew("2.0.0", "1.14.3", true)).toEqual({ show: true, since: "1.14.3" });
	});

	test("patches can announce new notes, while reinstalls and downgrades stay silent", () => {
		expect(decideWhatsNew("1.14.3", "1.14.0", true)).toEqual({ show: true, since: "1.14.0" });
		expect(decideWhatsNew("1.14.3", "1.14.4", true)).toEqual({ show: false });
		expect(decideWhatsNew("1.14.0", "1.14.0", true)).toEqual({ show: false });
		expect(decideWhatsNew("1.13.0", "1.14.0", true)).toEqual({ show: false });
	});

	test("without a record, an existing installation gets every note", () => {
		expect(decideWhatsNew("1.14.0", null, true)).toEqual({ show: true, since: null });
		expect(decideWhatsNew("1.14.0", null, false)).toEqual({ show: false });
		expect(decideWhatsNew("1.14.0", "corrupted", true)).toEqual({ show: true, since: null });
	});

	test("a fresh installation keeps onboarding in front even if a version was recorded", () => {
		expect(decideWhatsNew("1.14.0", "1.12.0", false)).toEqual({ show: false });
	});

	test("an unreadable current version never opens the dialog", () => {
		expect(decideWhatsNew("dev", "1.0.0", true)).toEqual({ show: false });
	});
});

describe("releaseKeysBetween", () => {
	const keys = ["1_12", "1_14", "1_13", "not_a_version"];

	test("keeps (since, current], newest first", () => {
		expect(releaseKeysBetween(keys, "1.14.0", "1.12.4")).toEqual(["1_14", "1_13"]);
		expect(releaseKeysBetween(keys, "1.13.2", "1.11.0")).toEqual(["1_13", "1_12"]);
	});

	test("only includes patch notes once that patch is installed", () => {
		const patches = ["1_14", "1_14_2", "1_14_1", "1_15"];
		expect(releaseKeysBetween(patches, "1.14.1", "1.14.0")).toEqual(["1_14_1"]);
		expect(releaseKeysBetween(patches, "1.14.2", "1.14.0")).toEqual(["1_14_2", "1_14_1"]);
		expect(releaseKeysBetween(patches, "1.14.1", "1.14.1")).toEqual([]);
	});

	test("an unknown previous version shows every note up to the current one", () => {
		expect(releaseKeysBetween(keys, "1.14.1", null)).toEqual(["1_14", "1_13", "1_12"]);
	});

	test("notes for a newer line than the installed app are never shown", () => {
		expect(releaseKeysBetween(keys, "1.13.0", null)).toEqual(["1_13", "1_12"]);
	});

	test("sorts major and minor numerically and preserves order and duplicates on ties", () => {
		expect(
			releaseKeysBetween(["2_9", "2.10", "3_0", "2_10", "2_10", "1_99"], "3.0.1", "1.99.2"),
		).toEqual(["3_0", "2.10", "2_10", "2_10", "2_9"]);
	});

	test("handles invalid bounds and an empty interval", () => {
		expect(releaseKeysBetween(keys, "dev", null)).toEqual([]);
		expect(releaseKeysBetween(keys, "1.14.0", "dev")).toEqual(["1_14", "1_13", "1_12"]);
		expect(releaseKeysBetween(keys, "1.14.0", "1.14.1")).toEqual([]);
		expect(releaseKeysBetween(keys, "1.14.0", "2.0.0")).toEqual([]);
	});
});
