const EMPTY_AFTER_MS = 1000;
/** Well under the 90 s after which overlay_window.rs stops trusting the last report. */
const REPEAT_MS = 30_000;

/**
 * Whatever is not known to draw nothing counts as content, so a new element that nobody thought of
 * here keeps the overlay shown. Sonner leaves its empty live region mounted.
 */
const CONTENT = "body :not([data-overlay-shell], script, section[aria-live]:empty)";
const hasContent = () =>
	document.querySelector(CONTENT) !== null || !!document.body.textContent?.trim();

/**
 * Returns the function to call after each change of the page. Content is reported at once, without
 * waiting for a timer or a frame: a hidden page can be deprived of both.
 */
export function createBlankReporter(
	hasContent: () => boolean,
	setBlank: (blank: boolean) => Promise<unknown>,
): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let blank = false;
	const send = (value: boolean) => setBlank(value).catch(() => {});

	function report() {
		timer = undefined;
		if (hasContent()) return update();
		blank = true;
		timer = setTimeout(report, REPEAT_MS);
		// Native calls can overtake each other: content that came meanwhile has the last word.
		void send(true).then(() => {
			if (!blank) void send(false);
		});
	}
	function update() {
		if (!hasContent()) {
			timer ??= setTimeout(report, EMPTY_AFTER_MS);
			return;
		}
		clearTimeout(timer);
		timer = undefined;
		if (!blank) return;
		blank = false;
		void send(false);
	}

	// The page before a reload may have left the overlay blank.
	void send(false);
	update();
	return update;
}

/** Tells the native side whether this page has anything to draw. */
export function watchOverlayContent(setBlank: (blank: boolean) => Promise<unknown>): void {
	const update = createBlankReporter(hasContent, setBlank);
	new MutationObserver(update).observe(document.body, {
		childList: true,
		subtree: true,
		characterData: true,
	});
}
