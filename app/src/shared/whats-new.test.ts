import { describe, expect, test } from "bun:test";
import { decideWhatsNew, releaseKeysBetween } from "./whats-new";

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
		expect(decideWhatsNew("1.14.0", "corrupted", true)).toEqual({ show: true, since: null });
	});

	test("an unreadable current version never opens the dialog", () => {
		expect(decideWhatsNew("dev", "1.0.0", true)).toEqual({ show: false });
	});
});

describe("releaseKeysBetween", () => {
	const keys = ["1_12", "1_14", "1_13", "not_a_version"];

	test("only includes patch notes once that patch is installed", () => {
		const patches = ["1_14", "1_14_2", "1_14_1", "1_15"];
		expect(releaseKeysBetween(patches, "1.14.1", "1.14.0")).toEqual(["1_14_1"]);
		expect(releaseKeysBetween(patches, "1.14.2", "1.14.0")).toEqual(["1_14_2", "1_14_1"]);
		expect(releaseKeysBetween(patches, "1.14.1", "1.14.1")).toEqual([]);
	});

	test("an unknown previous version shows every note up to the current one", () => {
		expect(releaseKeysBetween(keys, "1.14.1", null)).toEqual(["1_14", "1_13", "1_12"]);
	});

	test("an unreadable installed version has no notes", () => {
		expect(releaseKeysBetween(keys, "dev", null)).toEqual([]);
	});

	test("sorts major and minor numerically", () => {
		expect(releaseKeysBetween(["2_9", "3_0", "2_10", "1_99"], "3.0.1", "1.99.2")).toEqual([
			"3_0",
			"2_10",
			"2_9",
		]);
	});
});
