import { cn } from "@memeover/ui/lib/utils";
import { useShortcutHint } from "@ui-sdk/react/shortcuts";
import { toUiSdkShortcut } from "./shortcut-format";

export interface OverlayShortcutHint {
	text: string;
	ariaKeyshortcuts: string;
}

/** Returns platform-formatted keycap text and `aria-keyshortcuts` for a stored overlay shortcut. */
export function useOverlayShortcutHint(
	shortcut: string | null | undefined,
): OverlayShortcutHint | null {
	const uiSdkKeys = toUiSdkShortcut(shortcut);
	const hint = useShortcutHint(uiSdkKeys ?? "");
	if (!uiSdkKeys || !hint.text) return null;
	return hint;
}

export interface ShortcutKbdProps {
	shortcut: string | null | undefined;
	size?: "sm" | "default";
	className?: string;
}

/** Renders platform-native `<kbd>` hints (`⌘⇧→` on macOS, `Ctrl+Shift+Right` elsewhere) via `@ui-sdk/react/shortcuts`. */
export function ShortcutKbd({ shortcut, size = "default", className }: ShortcutKbdProps) {
	const hint = useOverlayShortcutHint(shortcut);
	if (!hint) return null;

	return (
		<kbd
			data-slot="kbd"
			className={cn(
				"inline-flex shrink-0 items-center justify-center rounded border border-foreground/25 bg-muted/80 font-mono font-semibold tabular-nums tracking-tight text-foreground shadow-[0_1px_0_0_var(--border)] select-none",
				size === "sm"
					? "min-h-5 px-1.5 text-[11px] leading-none"
					: "min-h-6 px-2 text-xs leading-none",
				className,
			)}
		>
			<span aria-hidden="true">{hint.text}</span>
		</kbd>
	);
}
