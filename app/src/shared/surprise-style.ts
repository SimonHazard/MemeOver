import { z } from "zod";

// Minimum, maximum, slider step, default and displayed unit.
export const surpriseRanges = {
	zoomMs: [0, 600, 10, 160, "ms"],
	delayMs: [0, 300, 10, 0, "ms"],
	avatarSize: [50, 150, 5, 100, "%"],
	ringWidth: [0, 25, 1, 14, "%"],
	startScale: [1, 100, 1, 2, "%"],
	waveMs: [0, 800, 10, 320, "ms"],
	staggerMs: [0, 80, 5, 35, "ms"],
	waveHeight: [0, 50, 1, 16, "%"],
	nameSize: [50, 150, 5, 100, "%"],
	glow: [0, 100, 5, 45, "%"],
	captionScale: [100, 400, 10, 300, "%"],
	outline: [0, 25, 1, 15, "%"],
	corners: [0, 8, 1, 3, "%"],
} as const;

function range(key: keyof typeof surpriseRanges) {
	const [min, max, , fallback] = surpriseRanges[key];
	return z.number().min(min).max(max).catch(fallback);
}
const color = (fallback: string) =>
	z
		.string()
		.regex(/^#[0-9a-f]{6}$/i)
		.catch(fallback);
export const surpriseStyleSchema = z.object({
	zoomMs: range("zoomMs"),
	delayMs: range("delayMs"),
	avatarSize: range("avatarSize"),
	ringWidth: range("ringWidth"),
	startScale: range("startScale"),
	waveMs: range("waveMs"),
	staggerMs: range("staggerMs"),
	waveHeight: range("waveHeight"),
	nameSize: range("nameSize"),
	glow: range("glow"),
	captionScale: range("captionScale"),
	outline: range("outline"),
	corners: range("corners"),
	avatar: z.boolean().catch(true),
	name: z.boolean().catch(true),
	caps: z.boolean().catch(true),
	caption: z.boolean().catch(true),
	ringColor: color("#91ff27"),
	nameColor: color("#ffffff"),
	outlineColor: color("#000000"),
});
export type SurpriseStyle = z.infer<typeof surpriseStyleSchema>;
export const defaultSurpriseStyle = surpriseStyleSchema.parse({});
