import { cn } from "@memeover/ui/lib/utils";
import { useHotkeyRecorder } from "@tanstack/react-hotkeys";
import { AlertCircle, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
	recordedShortcut,
	type ShortcutValidationError,
	validateOverlayShortcut,
} from "@/shared/shortcut-format";
import { ShortcutKbd, useOverlayShortcutHint } from "@/shared/shortcut-kbd";
import type { ShortcutRegistrationError } from "@/shared/shortcuts";
import type { OverlayShortcutAction, OverlayShortcuts } from "@/shared/types";
import { settingsCloseRequests } from "../../settings-close";

interface ShortcutRecorderRowProps {
	action: OverlayShortcutAction;
	value: string | null;
	allShortcuts: OverlayShortcuts;
	runtimeError?: ShortcutRegistrationError;
	isAnotherRowRecording: boolean;
	disabled?: boolean;
	onRecordingChange: (action: OverlayShortcutAction, recording: boolean) => void;
	onChange: (action: OverlayShortcutAction, shortcut: string | null) => void;
}

function decodeValidationMessage(message: string | undefined): ShortcutValidationError {
	if (message === "modifier_required" || message === "reserved") return { code: message };
	if (message?.startsWith("duplicate:")) {
		return {
			code: "duplicate",
			conflictAction: message.slice("duplicate:".length) as OverlayShortcutAction,
		};
	}
	return { code: "unsupported_key" };
}

export function ShortcutRecorderRow({
	action,
	value,
	allShortcuts,
	runtimeError,
	isAnotherRowRecording,
	disabled = false,
	onRecordingChange,
	onChange,
}: ShortcutRecorderRowProps) {
	const { t } = useTranslation();
	const errorId = useId();
	const hintId = useId();
	const rowRef = useRef<HTMLDivElement>(null);
	const buttonRef = useRef<HTMLButtonElement>(null);
	const [localError, setLocalError] = useState<ShortcutValidationError | null>(null);

	const actionLabel = t(`shortcuts.actions.${action}.label`);
	const actionDesc = t(`shortcuts.actions.${action}.desc`);
	const hint = useOverlayShortcutHint(value);

	const recorder = useHotkeyRecorder({
		recordBy: "code",
		cancelOnBlur: true,
		ignoreInputs: true,
		validate: (hotkey, { event }) => {
			const result = validateOverlayShortcut(
				recordedShortcut(hotkey, event.key),
				action,
				allShortcuts,
			);
			if (result.ok) return true;
			if (result.code === "duplicate") return `duplicate:${result.conflictAction}`;
			return result.code;
		},
		onRecord: (hotkey, { event }) => {
			setLocalError(null);
			onRecordingChange(action, false);
			onChange(action, recordedShortcut(hotkey, event.key));
		},
		onCancel: () => {
			setLocalError(null);
			onRecordingChange(action, false);
		},
		onClear: () => {
			setLocalError(null);
			onRecordingChange(action, false);
			onChange(action, null);
		},
		onReject: (rejection) => {
			setLocalError(decodeValidationMessage(rejection.message));
		},
	});

	const { isRecording, startRecording, cancelRecording, stopRecording } = recorder;

	useEffect(() => {
		if (isAnotherRowRecording && isRecording) {
			setLocalError(null);
			stopRecording();
		}
	}, [isAnotherRowRecording, isRecording, stopRecording]);

	useEffect(() => {
		return () => {
			stopRecording();
		};
	}, [stopRecording]);

	// The dock's dialog can cover this row and closing may only hide the window: neither may leave
	// it listening, with global shortcuts suspended.
	useEffect(() => {
		if (!isRecording) return;
		const onPointerDown = (event: PointerEvent) => {
			if (!rowRef.current?.contains(event.target as Node)) cancelRecording();
		};
		window.addEventListener("pointerdown", onPointerDown, true);
		settingsCloseRequests.addEventListener("close", cancelRecording);
		return () => {
			window.removeEventListener("pointerdown", onPointerDown, true);
			settingsCloseRequests.removeEventListener("close", cancelRecording);
		};
	}, [isRecording, cancelRecording]);

	const handleToggleRecord = () => {
		if (disabled) return;
		if (isRecording) {
			cancelRecording();
			return;
		}
		setLocalError(null);
		onRecordingChange(action, true);
		startRecording();
	};

	const handleClear = () => {
		setLocalError(null);
		if (isRecording) {
			stopRecording();
			onRecordingChange(action, false);
		}
		onChange(action, null);
		buttonRef.current?.focus();
	};

	const errorMessage = (() => {
		if (localError) {
			switch (localError.code) {
				case "modifier_required":
					return t("shortcuts.errors.modifierRequired");
				case "reserved":
					return t("shortcuts.errors.reserved");
				case "duplicate":
					return t("shortcuts.errors.duplicate", {
						action: t(`shortcuts.actions.${localError.conflictAction}.label`),
					});
				case "unsupported_key":
					return t("shortcuts.errors.unsupportedKey");
			}
		}
		if (runtimeError) {
			switch (runtimeError.code) {
				case "conflict_os":
					return t("shortcuts.errors.conflictOs");
				case "conflict_internal":
					return t("shortcuts.errors.conflictInternal");
				case "invalid":
					return t("shortcuts.errors.invalid");
			}
		}
		return null;
	})();

	const hasError = errorMessage !== null;
	const describedBy =
		[isRecording ? hintId : null, hasError ? errorId : null].filter(Boolean).join(" ") || undefined;

	return (
		<div ref={rowRef} className="memo-register-row items-start">
			<div className="min-w-0 space-y-0.5">
				<span className="block text-sm font-semibold font-text text-foreground">{actionLabel}</span>
				<p className="max-w-[65ch] text-xs leading-relaxed text-pretty font-text text-muted-foreground">
					{actionDesc}
				</p>
			</div>

			<div className="flex shrink-0 items-center gap-2.5">
				<button
					ref={buttonRef}
					type="button"
					// Unlike `disabled`, keeps the focus here while the new shortcut is saved.
					aria-disabled={disabled || undefined}
					aria-pressed={isRecording}
					aria-invalid={hasError || undefined}
					aria-describedby={describedBy}
					aria-label={
						isRecording
							? t("shortcuts.recordingStatus", { action: actionLabel })
							: hint
								? t("shortcuts.recordActionCurrent", {
										action: actionLabel,
										shortcut: hint.text,
									})
								: t("shortcuts.recordAction", { action: actionLabel })
					}
					onClick={handleToggleRecord}
					className={cn(
						"relative inline-flex min-h-9 min-w-[8.5rem] cursor-pointer items-center justify-center gap-2 rounded-md border-2 px-3 py-1.5 text-xs font-medium font-text touch-manipulation select-none",
						"after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']",
						"transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out",
						"active:scale-[0.97] motion-reduce:active:scale-100 motion-reduce:transition-none",
						"outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
						"aria-disabled:opacity-50",
						isRecording
							? "border-primary bg-primary/10 text-foreground ring-2 ring-primary/30 shadow-none"
							: value
								? "border-foreground bg-background text-foreground shadow-[2px_2px_0px_0px_var(--nb-shadow)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent/50"
								: "border-dashed border-foreground/30 bg-background/60 text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:border-foreground/60 [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
						hasError && "border-destructive ring-2 ring-destructive/20",
					)}
				>
					{isRecording ? (
						<>
							<span
								aria-hidden="true"
								className="size-2 shrink-0 rounded-full bg-primary animate-pulse motion-reduce:animate-none"
							/>
							<span className="truncate">{t("shortcuts.recording")}</span>
						</>
					) : value ? (
						<ShortcutKbd shortcut={value} />
					) : (
						<span>{t("shortcuts.notSet")}</span>
					)}
				</button>

				{isRecording ? (
					<button
						type="button"
						onClick={cancelRecording}
						className={cn(
							"relative inline-flex h-8 cursor-pointer items-center justify-center rounded-md px-2 text-xs font-medium font-text text-muted-foreground touch-manipulation",
							"after:absolute after:-inset-1.5 after:content-['']",
							"transition-[color,background-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 motion-reduce:transition-none",
							"[@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
							"outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
						)}
					>
						{t("shortcuts.cancelRecording")}
					</button>
				) : value ? (
					<>
						<span aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />
						<button
							type="button"
							disabled={disabled}
							aria-label={t("shortcuts.clearAction", { action: actionLabel })}
							onClick={handleClear}
							className={cn(
								"relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-muted-foreground touch-manipulation",
								"after:absolute after:-inset-1.5 after:content-['']",
								"transition-[color,background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 motion-reduce:transition-none",
								"[@media(hover:hover)_and_(pointer:fine)]:hover:border-destructive/50 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-destructive/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-destructive",
								"outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
								"disabled:pointer-events-none disabled:opacity-50",
							)}
						>
							<X className="size-3.5" aria-hidden="true" />
						</button>
					</>
				) : null}
			</div>

			{isRecording && (
				<p
					id={hintId}
					aria-live="polite"
					className="w-full basis-full text-xs font-text text-muted-foreground"
				>
					{t("shortcuts.recordingHint")}
				</p>
			)}

			{hasError && (
				<div
					id={errorId}
					role="alert"
					className="flex w-full basis-full items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs font-medium font-text text-destructive"
				>
					<AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
					<span className="max-w-[65ch] text-pretty">{errorMessage}</span>
				</div>
			)}
		</div>
	);
}
