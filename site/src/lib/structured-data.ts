export interface FaqItem {
	question: string;
	answer: string;
}

export interface BreadcrumbItem {
	name: string;
	url: string;
}

export function buildFaqSchema(items: ReadonlyArray<FaqItem>): Record<string, unknown> {
	return {
		"@context": "https://schema.org",
		"@type": "FAQPage",
		mainEntity: items.map((item) => ({
			"@type": "Question",
			name: item.question,
			acceptedAnswer: {
				"@type": "Answer",
				text: item.answer,
			},
		})),
	};
}

export function buildBreadcrumbSchema(
	items: ReadonlyArray<BreadcrumbItem>,
): Record<string, unknown> {
	return {
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		itemListElement: items.map((item, index) => ({
			"@type": "ListItem",
			position: index + 1,
			name: item.name,
			item: item.url,
		})),
	};
}
