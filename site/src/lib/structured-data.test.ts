import { expect, test } from "bun:test";
import { buildBreadcrumbSchema, buildFaqSchema } from "./structured-data";

test("buildFaqSchema formats questions as schema.org FAQPage", () => {
	const schema = buildFaqSchema([
		{
			question: "MemeOver est-il inspiré du LiveChat de la Cacabox ?",
			answer: "Oui, c’est un projet indépendant inspiré de leur LiveChat.",
		},
	]);

	expect(schema).toEqual({
		"@context": "https://schema.org",
		"@type": "FAQPage",
		mainEntity: [
			{
				"@type": "Question",
				name: "MemeOver est-il inspiré du LiveChat de la Cacabox ?",
				acceptedAnswer: {
					"@type": "Answer",
					text: "Oui, c’est un projet indépendant inspiré de leur LiveChat.",
				},
			},
		],
	});
});

test("buildBreadcrumbSchema assigns 1-based positions", () => {
	const schema = buildBreadcrumbSchema([
		{ name: "MemeOver", url: "https://memeover.app/fr/" },
		{ name: "LiveChat Discord", url: "https://memeover.app/fr/livechat-discord/" },
	]);

	expect(schema).toEqual({
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		itemListElement: [
			{
				"@type": "ListItem",
				position: 1,
				name: "MemeOver",
				item: "https://memeover.app/fr/",
			},
			{
				"@type": "ListItem",
				position: 2,
				name: "LiveChat Discord",
				item: "https://memeover.app/fr/livechat-discord/",
			},
		],
	});
});
