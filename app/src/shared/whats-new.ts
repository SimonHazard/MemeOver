/** Key used by the legacy WebView storage and the native release notes store. */
export const WHATS_NEW_SEEN_KEY = "whats-new-seen";

type ReleaseVersion = readonly [major: number, minor: number, patch: number];

function parseVersion(version: string): ReleaseVersion | null {
	const match = /^v?(\d+)\.(\d+)(?:\.(\d+))?(?:[-+][\w.+-]+)?$/.exec(version.trim());
	return match ? [Number(match[1]), Number(match[2]), Number(match[3] ?? 0)] : null;
}

export function parseReleaseLine(version: string): readonly [number, number] | null {
	const parsed = parseVersion(version);
	return parsed ? [parsed[0], parsed[1]] : null;
}

function compareVersions(a: ReleaseVersion, b: ReleaseVersion) {
	return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export type WhatsNewDecision =
	| { show: false }
	/** `since` is null when the previous version is unknown. */
	| { show: true; since: string | null };

/** A newer installed version may announce new notes. Onboarding greets a fresh install. */
export function decideWhatsNew(
	current: string,
	seen: string | null,
	existingInstall: boolean,
): WhatsNewDecision {
	const now = parseVersion(current);
	if (!now || !existingInstall) return { show: false };
	const before = seen === null ? null : parseVersion(seen);
	if (!before) return { show: true, since: null };
	return compareVersions(now, before) > 0 ? { show: true, since: seen } : { show: false };
}

/** Notes in (since, current], newest first. i18next treats dots as nesting. */
export function releaseKeysBetween(
	keys: readonly string[],
	current: string,
	since: string | null,
): string[] {
	const upper = parseVersion(current);
	if (!upper) return [];
	const lower = since === null ? null : parseVersion(since);
	const matching: { key: string; version: ReleaseVersion }[] = [];
	for (const key of keys) {
		const version = parseVersion(key.replace(/_/g, "."));
		if (
			version &&
			compareVersions(version, upper) <= 0 &&
			(!lower || compareVersions(version, lower) > 0)
		) {
			matching.push({ key, version });
		}
	}
	return matching.sort((a, b) => compareVersions(b.version, a.version)).map((entry) => entry.key);
}
