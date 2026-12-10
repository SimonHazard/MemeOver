type Locale = "en" | "fr";
export type CallbackErrorKind =
	| "invalid_return"
	| "disabled"
	| "discord_unavailable"
	| "service_unavailable";

const HTML_CSP =
	"default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const MEMO_SVG =
	'<svg class="memo" viewBox="136 125 508 531" aria-hidden="true"><path fill="#000" d="M 329.500 127.048 C 319.569 128.242, 305.522 130.650, 298.500 132.364 C 285.364 135.570, 283.173 136.192, 274.500 139.182 C 265.033 142.445, 248.712 149.968, 240.836 154.699 C 238.271 156.239, 233.996 158.797, 231.336 160.382 C 211.264 172.346, 189.910 193.360, 174.960 215.862 C 167.193 227.553, 153 255.378, 153 258.915 C 153 259.527, 152.588 260.809, 152.084 261.764 C 150.562 264.650, 145.373 282.449, 143.124 292.500 C 142.018 297.440, 140.699 305.875, 138.901 319.500 C 136.002 341.458, 136.888 460.228, 140.078 477.500 C 143.916 498.274, 149.849 520.841, 152.159 523.450 C 152.621 523.973, 153 525.029, 153 525.799 C 153 529.057, 168.038 559.317, 172.664 565.367 C 173.674 566.688, 175.175 568.776, 176 570.007 C 176.825 571.238, 177.956 572.752, 178.513 573.373 C 179.070 573.993, 181.835 577.425, 184.658 581 C 195.153 594.291, 217.375 613.966, 230.894 621.938 C 247.899 631.964, 266.472 640.068, 282.500 644.453 C 285.800 645.356, 290.075 646.527, 292 647.054 C 323.735 655.748, 434.123 657.204, 474 649.455 C 487.511 646.829, 512.492 639.678, 514.450 637.875 C 514.972 637.394, 516.127 637, 517.016 637 C 519.163 637, 542.045 625.397, 549 620.781 C 558.282 614.621, 563.307 611.037, 568 607.230 C 575.112 601.460, 594.629 581.403, 598.178 576.215 C 599.953 573.622, 601.876 570.993, 602.452 570.373 C 603.605 569.132, 604.426 567.946, 609.372 560.376 C 613.613 553.884, 625 530.977, 625 528.937 C 625 528.092, 625.396 526.973, 625.881 526.450 C 629.542 522.501, 636.401 495.721, 640.082 471 C 643.788 446.110, 643.772 348.762, 640.057 317 C 639.084 308.677, 638.371 304.651, 635.370 290.500 C 633.273 280.616, 628.407 263.868, 626.072 258.500 C 625.593 257.400, 623.531 252.479, 621.488 247.564 C 619.446 242.650, 616.405 236.125, 614.731 233.064 C 613.057 230.004, 611.195 226.595, 610.594 225.488 C 592.207 191.659, 541.725 149.248, 510.524 141.417 C 508.934 141.018, 506.478 140.088, 505.067 139.352 C 503.655 138.615, 501.840 138.010, 501.033 138.006 C 500.227 138.003, 497.752 137.382, 495.533 136.627 C 487.085 133.750, 478.401 131.678, 459 127.909 C 451.308 126.415, 340.881 125.681, 329.500 127.048"/><path fill="#FBFBF8" d="M 467 237.599 C 438.674 242.715, 415.300 268.662, 405.380 306 C 400.114 325.821, 399.802 328.108, 399.650 348 C 399.349 387.153, 409.424 411.111, 425.500 409.469 C 433.290 408.673, 470.957 401.070, 484.500 397.560 C 487.250 396.847, 495.575 394.804, 503 393.020 C 520.788 388.745, 521.410 388.234, 526.776 373.500 C 533.768 354.297, 537.132 308.223, 531.620 307.164 C 530.586 306.966, 529.461 307.195, 529.120 307.675 C 523.877 315.046, 504.707 317.126, 493.635 311.524 C 467.561 298.332, 471.815 255.574, 499.803 249.531 C 513.064 246.668, 481.120 235.048, 467 237.599 M 291.712 258 C 244.629 272.784, 216.841 349.638, 234.127 417.268 C 236.492 426.524, 244.123 440.190, 248.036 442.178 C 252.663 444.528, 266.674 442.258, 307 432.623 C 310.575 431.769, 316.425 430.391, 320 429.560 C 351.323 422.280, 352.179 421.443, 360.966 389.500 C 365.243 373.950, 368.341 330, 365.160 330 C 364.698 330, 361.435 331.444, 357.910 333.209 C 349.350 337.496, 335.969 338.410, 328.939 335.188 C 300.399 322.110, 303.335 277.039, 333.250 269.014 C 339.320 267.386, 339.228 266.196, 332.749 262.530 C 320.669 255.695, 304.675 253.929, 291.712 258"/></svg>';

const FAVICON_DATA_URI =
	"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='10' fill='%23f3c130'/%3E%3Crect x='3' y='3' width='58' height='58' rx='8' fill='none' stroke='%23000' stroke-width='4'/%3E%3Ccircle cx='32' cy='32' r='20' fill='%23000'/%3E%3Cellipse cx='25' cy='32' rx='5.5' ry='7.5' fill='%23fbfbf8'/%3E%3Cellipse cx='39' cy='30' rx='5.5' ry='7.5' fill='%23fbfbf8'/%3E%3Ccircle cx='27' cy='30' r='2.5' fill='%23000'/%3E%3Ccircle cx='41' cy='28' r='2.5' fill='%23000'/%3E%3C/svg%3E";

const ICON_ALERT =
	'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square" aria-hidden="true"><path d="M12 7v6"/><path d="M12 17h.01"/></svg>';

const STYLES = `
:root {
  color-scheme: light dark;
  --bg: #faf9f5;
  --bg-dot: rgba(38, 38, 36, 0.08);
  --card: #ffffff;
  --surface: #f5f4ef;
  --ink: #262624;
  --muted: #585854;
  --shadow: #000000;
  --primary: #f3c130;
  --danger: #d93829;
  --danger-ink: #ffffff;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0c0c0b;
    --bg-dot: rgba(231, 230, 224, 0.08);
    --card: #1c1c1a;
    --surface: #262624;
    --ink: #e7e6e0;
    --muted: #cfcec7;
    --shadow: #ffffff;
    --danger: #f26b5b;
    --danger-ink: #0c0c0b;
  }
}
* { box-sizing: border-box; }
html, body { height: 100%; margin: 0; }
body {
  display: grid;
  place-items: center;
  padding: 24px;
  background-color: var(--bg);
  background-image: radial-gradient(var(--bg-dot) 1.5px, transparent 1.5px);
  background-size: 20px 20px;
  color: var(--ink);
  font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
.stage {
  width: 100%;
  max-width: 440px;
}
.card {
  background: var(--card);
  border: 2.5px solid var(--ink);
  box-shadow: 6px 6px 0 var(--shadow);
  padding: 28px;
}
.brand-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 22px;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 12px;
}
.logo-box {
  width: 44px;
  height: 44px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  background: var(--primary);
  border: 2px solid var(--ink);
  box-shadow: 3px 3px 0 var(--shadow);
}
.memo {
  width: 28px;
  height: 28px;
  display: block;
}
.brand-name {
  font-weight: 900;
  font-size: 18px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.badge {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 4px 10px;
  border: 2px solid var(--ink);
  background: var(--danger);
  color: var(--danger-ink);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
}
.badge svg {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
}
h1 {
  margin: 0 0 10px;
  font-size: 24px;
  line-height: 1.2;
  font-weight: 900;
  letter-spacing: -0.01em;
}
p {
  margin: 0;
  font-size: 15px;
  color: var(--muted);
}
.hint {
  margin-top: 20px;
  padding: 12px 14px;
  background: var(--surface);
  border: 2px solid var(--ink);
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}
@media (prefers-reduced-motion: no-preference) {
  .stage {
    animation: enter 240ms cubic-bezier(0.23, 1, 0.32, 1) both;
  }
  @keyframes enter {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }
}
`;

const COPY: Record<
	Locale,
	Record<
		CallbackErrorKind,
		{ pageTitle: string; badge: string; title: string; body: string; hint: string }
	>
> = {
	fr: {
		invalid_return: {
			pageTitle: "MemeOver — Lien expiré",
			badge: "Lien expiré",
			title: "Ce lien de connexion n’est plus valide",
			body: "Il a peut-être déjà été utilisé ou a expiré. Relancez la connexion Discord depuis MemeOver.",
			hint: "Vous pouvez fermer cet onglet et réessayer dans MemeOver.",
		},
		disabled: {
			pageTitle: "MemeOver — Indisponible",
			badge: "Indisponible",
			title: "Connexion Discord indisponible",
			body: "La connexion avec Discord n’est pas active sur ce serveur pour le moment.",
			hint: "Revenez dans MemeOver pour utiliser un code de configuration.",
		},
		discord_unavailable: {
			pageTitle: "MemeOver — Erreur",
			badge: "Indisponible",
			title: "Discord est temporairement indisponible",
			body: "Impossible de finaliser la connexion pour l’instant. Réessayez dans un instant depuis MemeOver.",
			hint: "Vous pouvez fermer cet onglet.",
		},
		service_unavailable: {
			pageTitle: "MemeOver — Erreur",
			badge: "Erreur",
			title: "Connexion interrompue",
			body: "Une erreur est survenue lors du retour de Discord. Revenez dans MemeOver pour réessayer.",
			hint: "Vous pouvez fermer cet onglet.",
		},
	},
	en: {
		invalid_return: {
			pageTitle: "MemeOver — Link expired",
			badge: "Link expired",
			title: "This sign-in link is no longer valid",
			body: "It may have already been used or expired. Start Discord sign-in again from MemeOver.",
			hint: "You can close this tab and try again in MemeOver.",
		},
		disabled: {
			pageTitle: "MemeOver — Unavailable",
			badge: "Unavailable",
			title: "Discord sign-in is unavailable",
			body: "Signing in with Discord is not enabled on this server right now.",
			hint: "Return to MemeOver to connect with a setup code instead.",
		},
		discord_unavailable: {
			pageTitle: "MemeOver — Error",
			badge: "Unavailable",
			title: "Discord is temporarily unavailable",
			body: "Sign-in couldn’t finish right now. Try again in a moment from MemeOver.",
			hint: "You can close this tab.",
		},
		service_unavailable: {
			pageTitle: "MemeOver — Error",
			badge: "Error",
			title: "Sign-in didn’t complete",
			body: "Something went wrong while returning from Discord. Return to MemeOver to try again.",
			hint: "You can close this tab.",
		},
	},
};

export function acceptsHtml(request?: Request): boolean {
	return request?.headers.get("accept")?.toLowerCase().includes("text/html") ?? false;
}

function resolveLocale(request?: Request): Locale {
	const header = request?.headers.get("accept-language");
	if (!header) return "en";
	let best: { q: number; locale: Locale } | undefined;
	for (const part of header.split(",")) {
		const [rawTag, ...params] = part.trim().split(";");
		const tag = rawTag?.trim().toLowerCase();
		if (!tag) continue;
		const locale: Locale | undefined =
			tag === "fr" || tag.startsWith("fr-")
				? "fr"
				: tag === "en" || tag.startsWith("en-")
					? "en"
					: undefined;
		if (!locale) continue;
		let q = 1;
		for (const param of params) {
			const trimmed = param.trim().toLowerCase();
			if (trimmed.startsWith("q=")) {
				const parsed = Number.parseFloat(trimmed.slice(2));
				if (Number.isFinite(parsed)) q = Math.min(1, Math.max(0, parsed));
			}
		}
		if (q <= 0) continue;
		if (!best || q > best.q) best = { q, locale };
	}
	return best?.locale ?? "en";
}

export function renderCallbackErrorPage(
	kind: CallbackErrorKind,
	status: number,
	request?: Request,
): Response {
	const locale = resolveLocale(request);
	const copy = COPY[locale][kind];
	const html = `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>${copy.pageTitle}</title><link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}"><style>${STYLES}</style></head><body><main class="stage"><section class="card" role="alert"><div class="brand-row"><div class="brand"><div class="logo-box">${MEMO_SVG}</div><span class="brand-name">MemeOver</span></div><span class="badge">${ICON_ALERT}${copy.badge}</span></div><h1>${copy.title}</h1><p>${copy.body}</p><div class="hint">${copy.hint}</div></section></main></body></html>`;
	return new Response(html, {
		status,
		headers: {
			"cache-control": "no-store",
			"content-security-policy": HTML_CSP,
			"content-type": "text/html; charset=utf-8",
			"referrer-policy": "no-referrer",
			vary: "Accept, Accept-Language",
			"x-content-type-options": "nosniff",
		},
	});
}
