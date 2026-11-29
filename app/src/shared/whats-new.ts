/** localStorage key holding the last app version whose release notes were handled. */
export const WHATS_NEW_SEEN_KEY = "whats-new-seen";

type ReleaseLine = readonly [major: number, minor: number];

/** "1.14.2" or "v1.14.0-beta.1" → [1, 14]; anything else → null. */
export function parseReleaseLine(version: string): ReleaseLine | null {
	const match = /^v?(\d+)\.(\d+)(?:\.\d+)?/.exec(version.trim());
	return match ? [Number(match[1]), Number(match[2])] : null;
}

function compareLines(a: ReleaseLine, b: ReleaseLine) {
	return a[0] - b[0] || a[1] - b[1];
}

export type WhatsNewDecision =
	| { show: false }
	/** `since` is null when the previous version is unknown: show every note up to `current`. */
	| { show: true; since: string | null };

/**
 * Only a new major or minor release line opens the dialog; patches, reinstalls and downgrades
 * stay silent. Without a record, a finished onboarding means the previous version predates this
 * feature (show its notes); otherwise it is a fresh install, which onboarding already greets.
 */
export function decideWhatsNew(
	current: string,
	seen: string | null,
	onboarded: boolean,
): WhatsNewDecision {
	const now = parseReleaseLine(current);
	if (!now) return { show: false };
	if (seen === null) return onboarded ? { show: true, since: null } : { show: false };
	const before = parseReleaseLine(seen);
	if (!before) return onboarded ? { show: true, since: null } : { show: false };
	return compareLines(now, before) > 0 ? { show: true, since: seen } : { show: false };
}

/**
 * Release lines with notes in (since, current], newest first. Locale keys use "1_14" because
 * i18next reads dots as nesting.
 */
export function releaseKeysBetween(
	keys: readonly string[],
	current: string,
	since: string | null,
): string[] {
	const upper = parseReleaseLine(current);
	if (!upper) return [];
	const lower = since === null ? null : parseReleaseLine(since);
	return keys
		.map((key) => ({ key, line: parseReleaseLine(key.replace("_", ".")) }))
		.filter(
			(entry): entry is { key: string; line: ReleaseLine } =>
				entry.line !== null &&
				compareLines(entry.line, upper) <= 0 &&
				(lower === null || compareLines(entry.line, lower) > 0),
		)
		.sort((a, b) => compareLines(b.line, a.line))
		.map((entry) => entry.key);
}
