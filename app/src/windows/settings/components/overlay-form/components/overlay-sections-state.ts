import { create } from "zustand";

export type SectionName =
	| "appearance"
	| "notifications"
	| "placement"
	| "reactions"
	| "timing"
	| "types";

// Position and size share the first screen with the preview.
const INITIALLY_OPEN: ReadonlySet<SectionName> = new Set(["placement"]);

export const useOpenOverlaySections = create<{ open: ReadonlySet<SectionName> }>(() => ({
	open: INITIALLY_OPEN,
}));

export function toggleOverlaySection(name: SectionName) {
	useOpenOverlaySections.setState(({ open }) => {
		const next = new Set(open);
		if (open.has(name)) next.delete(name);
		else next.add(name);
		return { open: next };
	});
}

export function resetOverlaySections() {
	useOpenOverlaySections.setState({ open: INITIALLY_OPEN });
}
