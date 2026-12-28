import { en, type Translations } from "./en";
import { fr } from "./fr";

export type { Translations };
export type Locale = "en" | "fr";

const translations: Record<Locale, Translations> = { en, fr };

export function getTranslations(lang: Locale): Translations {
	return translations[lang];
}

export function getLangFromUrl(url: URL): Locale {
	const [, lang] = url.pathname.split("/");
	if (lang === "fr") return "fr";
	return "en";
}

// Cloudflare serves directory pages at `/page/` and 307-redirects `/page`; hreflang and internal
// links must target the final URL or search engines ignore the alternate pair.
function withTrailingSlash(path: string): string {
	return path.endsWith("/") ? path : `${path}/`;
}

export function getLocalizedPath(lang: Locale, path: string): string {
	return withTrailingSlash(lang === "en" ? path : `/${lang}${path}`);
}

function normalizePathname(pathname: string): string {
	if (pathname === "/") return pathname;
	return pathname.replace(/\/$/, "");
}

export function getAlternateLocalePath(pathname: string): string {
	const normalized = normalizePathname(pathname);
	if (normalized === "/fr") return "/";
	if (normalized.startsWith("/fr/")) return withTrailingSlash(normalized.slice(3));
	return getLocalizedPath("fr", normalized);
}
