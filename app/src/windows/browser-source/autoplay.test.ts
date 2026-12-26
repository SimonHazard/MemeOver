import { describe, expect, test } from "bun:test";
import { type AutoplayProbeResult, classifyAutoplayError, resolveSourceMode } from "./autoplay";

describe("source mode detection", () => {
	const probing = (...results: AutoplayProbeResult[]) => {
		const calls = { count: 0 };
		const probe = async () => results[calls.count++] ?? "inconclusive";
		return { calls, probe };
	};

	test("only NotAllowedError counts as a refusal", () => {
		expect(classifyAutoplayError(new DOMException("Blocked", "NotAllowedError"))).toBe("blocked");
		expect(classifyAutoplayError(new Error("Autoplay probe timed out"))).toBe("inconclusive");
		expect(classifyAutoplayError(new DOMException("No codec", "NotSupportedError"))).toBe(
			"inconclusive",
		);
	});

	test("an inconclusive probe is retried and can still be refused", async () => {
		const later = probing("inconclusive", "blocked");
		expect(await resolveSourceMode(later.probe)).toBe("preview");
		expect(later.calls.count).toBe(2);
	});
});
