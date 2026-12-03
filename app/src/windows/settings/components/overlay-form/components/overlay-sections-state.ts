import { create } from "zustand";

export type SectionName =
	| "appearance"
	| "notifications"
	| "placement"
	| "profiles"
	| "reactions"
	| "text"
	| "timing"
	| "types";

export const useOpenOverlaySections = create<{ open: ReadonlySet<SectionName> }>(() => ({
	open: new Set(),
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
	useOpenOverlaySections.setState({ open: new Set() });
}
