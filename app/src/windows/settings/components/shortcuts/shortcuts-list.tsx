import { detectPlatform } from "@tanstack/react-hotkeys";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmActionButton } from "@/components/confirm-action-button";
import { loadSettings, patchSettings } from "@/shared/settings";
import {
	pauseGlobalShortcuts,
	resumeGlobalShortcuts,
	useShortcutRuntimeStore,
} from "@/shared/shortcuts";
import { useAppStore } from "@/shared/store";
import {
	DEFAULT_OVERLAY_SHORTCUTS,
	OVERLAY_SHORTCUT_ACTIONS,
	type OverlayShortcutAction,
	type OverlayShortcuts,
} from "@/shared/types";
import { ShortcutRecorderRow } from "./shortcut-recorder-row";

const SHORTCUT_GROUPS: ReadonlyArray<{
	id: string;
	titleKey: "shortcuts.groupPlayback" | "shortcuts.groupOverlay";
	actions: readonly OverlayShortcutAction[];
}> = [
	{
		id: "playback",
		titleKey: "shortcuts.groupPlayback",
		actions: ["skipCurrent", "toggleLocalPause", "clearQueue"],
	},
	{
		id: "overlay",
		titleKey: "shortcuts.groupOverlay",
		actions: ["toggleOverlayMute", "toggleOverlayVisibility", "reloadOverlay"],
	},
];

export function ShortcutsList() {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const storeShortcuts = useAppStore((s) => s.settings.shortcuts);
	const runtimeErrors = useShortcutRuntimeStore((s) => s.errors);
	const { data: settings } = useQuery({ queryKey: ["settings"], queryFn: loadSettings });
	const [activeRecordingAction, setActiveRecordingAction] = useState<OverlayShortcutAction | null>(
		null,
	);
	const isRecording = activeRecordingAction !== null;
	const platform = detectPlatform();

	const shortcuts: OverlayShortcuts = settings?.shortcuts ?? storeShortcuts;
	const hasAnyShortcut = OVERLAY_SHORTCUT_ACTIONS.some((action) => shortcuts[action] !== null);

	// Shortcuts already set must reach the recorder instead of running their action.
	useEffect(() => {
		if (!isRecording) return;
		void pauseGlobalShortcuts();
		return () => void resumeGlobalShortcuts();
	}, [isRecording]);

	const { mutate: saveShortcuts, isPending: isSaving } = useMutation({
		mutationFn: async (next: OverlayShortcuts) => {
			useAppStore.getState().updateSettings({ shortcuts: next });
			return patchSettings((current) => ({ ...current, shortcuts: next }));
		},
		onSuccess: (updated) => {
			queryClient.setQueryData(["settings"], updated);
			useAppStore.getState().updateSettings({ shortcuts: updated.shortcuts });
		},
		onError: async () => {
			toast.error(t("toast.settingsError"));
			const current = await loadSettings().catch(() => null);
			if (current) {
				queryClient.setQueryData(["settings"], current);
				useAppStore.getState().updateSettings({ shortcuts: current.shortcuts });
			}
		},
	});

	function handleRecordingChange(action: OverlayShortcutAction, recording: boolean) {
		setActiveRecordingAction((current) => {
			if (recording) return action;
			return current === action ? null : current;
		});
	}

	function handleShortcutChange(action: OverlayShortcutAction, shortcut: string | null) {
		saveShortcuts({ ...shortcuts, [action]: shortcut });
	}

	function handleResetAll() {
		if (isRecording) return;
		saveShortcuts(
			{ ...DEFAULT_OVERLAY_SHORTCUTS },
			{
				onSuccess: () => {
					toast.success(t("shortcuts.resetSuccess"));
				},
			},
		);
	}

	return (
		<div className="divide-y divide-border">
			{SHORTCUT_GROUPS.map((group) => (
				<div key={group.id} className="divide-y divide-border">
					<div className="bg-muted/40 px-3 py-2 sm:px-4">
						<h3 className="text-[11px] font-semibold font-text uppercase tracking-wider text-muted-foreground">
							{t(group.titleKey)}
						</h3>
					</div>
					{group.actions.map((action) => (
						<ShortcutRecorderRow
							key={action}
							action={action}
							value={shortcuts[action]}
							allShortcuts={shortcuts}
							runtimeError={runtimeErrors[action]}
							disabled={isSaving}
							onRecordingChange={handleRecordingChange}
							onChange={handleShortcutChange}
						/>
					))}
				</div>
			))}

			<div className="memo-register-detail flex flex-wrap items-center justify-between gap-3">
				<div className="min-w-0 flex-1">
					{platform === "linux" && (
						<p className="flex max-w-[65ch] items-start gap-2 text-xs leading-relaxed text-pretty font-text text-muted-foreground">
							<Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
							<span>{t("shortcuts.linuxNote")}</span>
						</p>
					)}
				</div>

				<ConfirmActionButton
					label={t("shortcuts.resetAll")}
					title={t("shortcuts.resetAllTitle")}
					description={t("shortcuts.resetAllDesc")}
					confirmLabel={t("shortcuts.resetAllConfirm")}
					disabled={!hasAnyShortcut || isSaving || isRecording}
					onConfirm={handleResetAll}
					className="shrink-0"
				/>
			</div>
		</div>
	);
}
