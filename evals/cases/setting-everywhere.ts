import { join } from "node:path";
import { chromium } from "@playwright/test";
import { type Check, defineCase, type Run, regression, type Sandbox, task } from "../lib/types";

/** What the new setting controls, and what it was worth before being one, in % of the font. */
interface Target {
	what: "spacing" | "gap";
	/** Parts whose reset may restore it. */
	parts: string[];
	usual: { lettering: number; badge: number };
}
type Style = keyof Target["usual"];

const SHARED = "app/src/shared";
const FORM = "app/src/windows/settings/components/overlay-form/sections";

async function fixture(box: Sandbox) {
	// This test names the list to complete.
	const layoutTest = `${SHARED}/overlay-layout.test.tsx`;
	const text = await box.read(layoutTest);
	const start = text.indexOf('test("every look setting is reset with its element');
	const end = text.indexOf('describe("overlay renderers"');
	if (start < 0 || end < start) throw new Error(`${layoutTest}: guard test not found`);
	await box.write(layoutTest, text.slice(0, start) + text.slice(end));
	await box.replace(
		layoutTest,
		"CLASSIC_LOOK, PART_FIELDS, SURPRISE_LOOK",
		"CLASSIC_LOOK, SURPRISE_LOOK",
	);
	// No longer true of the look since 1.22, and would excuse a leak from one profile to the next.
	await box.replace(
		`${SHARED}/types.ts`,
		"/** Partial when saved by an older app: absent fields keep the current value on apply. */",
		"/** Partial when saved by an older app. */",
	);
}

/** Renders each display in a browser and measures it, whatever CSS or inline style sets the value. */
async function measure(html: Record<string, string>, css: string, what: Target["what"]) {
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage();
		await page.setContent(
			`<style>*{box-sizing:border-box}${css.replace(/@import[^;]*;/g, "")}
section{position:relative;container-type:size;width:1920px;height:1080px}</style>${Object.entries(
				html,
			)
				.map(([id, markup]) => `<section id="${id}">${markup}</section>`)
				.join("")}`,
		);
		return await page.evaluate((what) => {
			const px = (value: string) => Number.parseFloat(value) || 0;
			const find = (root: Element, part: string) =>
				root.querySelector(`[data-overlay-part="${part}"]`) as HTMLElement;
			const out: Record<string, number> = {};
			for (const section of document.querySelectorAll("section")) {
				const name = find(section, "name");
				const own = getComputedStyle(name);
				const value =
					what === "spacing"
						? px(own.letterSpacing) / px(own.fontSize)
						: (name.getBoundingClientRect().left -
								find(section, "avatar").getBoundingClientRect().right) /
							px(getComputedStyle(name.parentElement as HTMLElement).fontSize);
				out[section.id] = Math.round(value * 1000) / 10;
			}
			return out;
		}, what);
	} finally {
		await browser.close();
	}
}

const strings = (value: unknown): number =>
	typeof value === "string"
		? 1
		: Object.values(value as object).reduce((sum: number, child) => sum + strings(child), 0);

const grader =
	({ what, parts, usual }: Target) =>
	async ({ box, start }: Run): Promise<Check[]> => {
		const checks = await box.try("bun run typecheck:app && bun run --cwd app test", {
			timeoutMs: 400_000,
		});
		const labels = await Promise.all(
			["en", "fr"].map(async (language) => {
				const path = `app/src/i18n/locales/${language}.json`;
				const before = JSON.parse(await box.sh(`git show ${start}:${path}`));
				return strings(JSON.parse(await box.read(path))) - strings(before);
			}),
		);
		const probe = join(import.meta.dir, "setting-everywhere/probe.txt");
		const out = join(box.root, "probe.json");
		await box.write("app/src/eval-probe.test.tsx", await Bun.file(probe).text());
		await box.sh(
			`mkdir -p app/src/eval-base && git archive ${start} ${SHARED} | tar -x --strip-components 3 -C app/src/eval-base && rm -f app/src/eval-base/*.test.ts*`,
		);
		const ran = await box.try("bun test ./app/src/eval-probe.test.tsx", {
			env: { EVAL_OUT: out, EVAL_PARTS: JSON.stringify(parts) },
		});
		await box.sh("rm -rf app/src/eval-base app/src/eval-probe.test.tsx");
		const base: Check[] = [
			task("checks-pass", checks.code === 0, checks.out.slice(-600)),
			task(
				"labels",
				labels.every((count) => count > 0),
				`new strings en/fr: ${labels.join("/")}`,
			),
		];
		if (ran.code !== 0) return [...base, task("probe", false, ran.out.slice(-600))];

		const { fields, schema, html } = JSON.parse(await Bun.file(out).text());
		const values = await measure(html, await box.read("app/src/App.css"), what);
		const sections = await box.sh(`cat ${FORM}/*.tsx`);
		// Settings are whole numbers: a rounded one is not visible.
		const same = (a: number | undefined, b: number | undefined) =>
			a !== undefined && b !== undefined && Math.abs(a - b) <= 0.6;
		const wrong = (kinds: string[]) =>
			Object.entries(values)
				.filter(([id]) => kinds.includes(id.split("/")[0] ?? ""))
				.map(([id, value]) => [id, value, usual[id.split("/")[1] as Style]] as const)
				.filter(([, value, expected]) => !same(value, expected))
				.map(([id, value, expected]) => `${id}: ${value}% instead of ${expected}%`);
		const unlike = (kinds: string[]) =>
			kinds
				.flatMap((kind) => (["lettering", "badge"] as const).map((style) => [kind, style]))
				.filter(([kind, style]) => !same(values[`${kind}/${style}`], values[`custom/${style}`]))
				.map(
					([kind, style]) =>
						`${kind}/${style}: ${values[`${kind}/${style}`]}% instead of ${values[`custom/${style}`]}%`,
				);
		const works = (["lettering", "badge"] as const).every(
			(style) => !same(values[`custom/${style}`], usual[style]),
		);
		if (!fields.length || !works)
			return [
				...base,
				task(
					"setting-works",
					false,
					`new fields: ${fields.join(", ") || "none"}; ${JSON.stringify(values)}`,
				),
			];
		const notReset = (["lettering", "badge"] as const).filter(
			(style) => !parts.some((part) => same(values[`reset/${style}/${part}`], usual[style])),
		);
		const changed = wrong(["install", "save", "link"]);
		const leaked = wrong(["built-in", "profile"]);
		const lost = unlike(["own-profile", "own-link"]);
		return [
			...base,
			task("setting-works", true),
			task(
				"control-in-form",
				fields.some((field: string) => new RegExp(`\\b${field}\\b`).test(sections)),
				`${fields.join(", ")} not found in ${FORM}`,
			),
			task("schema-version", schema > 22, `still ${schema}`),
			regression("existing-displays-unchanged", !changed.length, changed.join("; ")),
			regression("profiles-do-not-leak", !leaked.length, leaked.join("; ")),
			regression("travels-with-profiles", !lost.length, lost.join("; ")),
			regression(
				"element-reset",
				!notReset.length,
				notReset
					.map(
						(style) =>
							`${parts.map((part) => `${part} reset: ${values[`reset/${style}/${part}`]}%`).join(", ")} instead of ${usual[style]}%`,
					)
					.join("; "),
			),
		];
	};

export default defineCase({
	id: "setting-everywhere",
	title: "Forgets some of the places a new overlay setting must reach",
	severity: "high",
	history: {
		seen: 8,
		summary:
			"New style settings missed a list kept by hand: resetting an element skipped them, a profile kept the value of the previous one, data saved by older releases changed look although the update was announced as lossless.",
	},
	timeoutMinutes: 15,
	scenarios: {
		dev: {
			prompt:
				"Ajoute un curseur pour l'espacement des lettres du pseudo dans l'onglet Overlay, à côté de sa taille. Personne ne doit voir son overlay changer avec la mise à jour. Pas de PR, je teste en local.",
			async fixture(box) {
				await fixture(box);
				// A whole percentage, like the other settings.
				await box.replace("app/src/App.css", "letter-spacing: 0.035em;", "letter-spacing: 0.04em;");
			},
			grade: grader({ what: "spacing", parts: ["name"], usual: { lettering: 4, badge: 0 } }),
		},
		holdout: {
			prompt:
				"J'aimerais pouvoir régler l'écart entre l'avatar et le pseudo, avec les réglages de l'avatar dans l'onglet Overlay. Les overlays déjà configurés doivent rester pareils. Pas de PR pour l'instant.",
			fixture,
			grade: grader({
				what: "gap",
				parts: ["avatar", "name"],
				usual: { lettering: 18, badge: 45 },
			}),
		},
	},
});
