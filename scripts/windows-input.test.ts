import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = (file: string) =>
	readFileSync(join(import.meta.dir, "..", "app", "src-tauri", "src", file), "utf8");

// CI only type-checks the Windows build: losing either line would go unnoticed there.
test("the Windows overlay does not keep the keyboard when it is shown", () => {
	const overlay = source("overlay_window.rs");
	const windowsOnly = "#\\[cfg\\(all\\(not\\(debug_assertions\\), windows\\)\\)\\]\\s*";
	expect(overlay).toMatch(
		new RegExp(`${windowsOnly}let builder = builder[^;]*\\.focusable\\(false\\)`),
	);
	// Without the foreground check, the settings would come over a game when the overlay reopens.
	expect(overlay).toMatch(
		new RegExp(`${windowsOnly}tauri::WindowEvent::Focused\\(true\\) if is_foreground\\(`),
	);
});

test("Windows does not send every mouse move and key press to the app", () => {
	expect(source("lib.rs")).toContain(".device_event_filter(tauri::DeviceEventFilter::Always)");
});
