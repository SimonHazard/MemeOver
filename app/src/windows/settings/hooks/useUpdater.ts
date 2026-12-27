import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useCallback, useRef, useState } from "react";
import { loadSettings } from "@/shared/settings";
import { useAppStore } from "@/shared/store";
import type { StagedUpdate } from "@/shared/types";
import {
	downloadManualUpdate,
	type ManualUpdate,
	type UpdateMeta,
	useManualUpdate,
} from "../manual-update";

export type { UpdateMeta } from "../manual-update";

export type UpdaterState =
	| { status: "idle" }
	| { status: "checking" }
	| ({ status: "available" } & UpdateMeta)
	| ManualUpdate
	/** Downloaded in the background by the auto-updater, applied on the next launch. */
	| ({ status: "staged" } & UpdateMeta)
	| { status: "up-to-date" };

// ─── Hook ────────────────────────────────────────────────────────────────────

function stagedMeta(staged: StagedUpdate): UpdateMeta {
	return { ...staged, date: null };
}

function publishAvailability(available: boolean) {
	useAppStore.getState().setUpdateAvailable(available);
	void emit("update-available", available);
}

export function useUpdater() {
	const [state, setState] = useState<UpdaterState>({ status: "idle" });
	const manual = useManualUpdate();
	const updateRef = useRef<Update | null>(null);
	const staged = useAppStore((s) => s.stagedUpdate);

	/**
	 * Checks GitHub for a newer version using the endpoint in tauri.conf.json.
	 * Returns true + the version string if an update is available.
	 */
	const checkForUpdates = useCallback(async (): Promise<
		{ found: true; version: string } | { found: false }
	> => {
		const alreadyStaged = useAppStore.getState().stagedUpdate;
		if (alreadyStaged) {
			setState({ status: "staged", ...stagedMeta(alreadyStaged) });
			return { found: false };
		}
		setState({ status: "checking" });
		try {
			const update = await check();
			if (update) {
				updateRef.current = update;
				publishAvailability(true);
				setState({
					status: "available",
					version: update.version,
					currentVersion: update.currentVersion,
					body: update.body ?? null,
					date: update.date ?? null,
				});
				return { found: true, version: update.version };
			}
			publishAvailability(false);
			setState({ status: "up-to-date" });
			return { found: false };
		} catch (err) {
			setState({
				status: "error",
				message: err instanceof Error ? err.message : "Unknown error",
			});
			return { found: false };
		}
	}, []);

	const startDownload = useCallback(async (meta: UpdateMeta): Promise<void> => {
		if (updateRef.current) await downloadManualUpdate(updateRef.current, meta);
	}, []);

	/** Installs the downloaded update and relaunches the app. */
	const installAndRelaunch = useCallback(async (): Promise<void> => {
		const ready = useManualUpdate.getState();
		if (ready?.status !== "ready-to-install") return;
		try {
			await ready.update.install();
			await relaunch();
		} catch (err) {
			useManualUpdate.setState(
				{
					status: "error",
					message: err instanceof Error ? err.message : "Install failed",
				},
				true,
			);
		}
	}, []);

	/** Applies the background-staged update now instead of waiting for the next launch. */
	const restartWithStaged = useCallback(async (): Promise<void> => {
		try {
			await invoke("auto_update_restart_now");
		} catch (err) {
			setState({
				status: "error",
				message: err instanceof Error ? err.message : String(err),
			});
		}
	}, []);

	const reset = useCallback(() => {
		useManualUpdate.setState(null, true);
		updateRef.current = null;
		setState({ status: "idle" });
	}, []);

	// A background stage can finish while the update card is already open.
	const effectiveState: UpdaterState =
		staged && (state.status === "idle" || state.status === "up-to-date")
			? { status: "staged", ...stagedMeta(staged) }
			: state;

	return {
		state: manual ?? effectiveState,
		checkForUpdates,
		startDownload,
		installAndRelaunch,
		restartWithStaged,
		reset,
	};
}

// ─── Background check ────────────────────────────────────────────────────────

/** Re-check cadence for long-running sessions (the app mostly lives in the tray). */
export const BACKGROUND_UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * Downloads and verifies the latest release in Rust without interrupting the
 * overlay. It is applied on the next launch (for Windows: on quit, or at the next automatic
 * start when the PC shut down without a quit).
 * Returns false when staging failed so callers can fall back to a plain check.
 */
export async function stageUpdateInBackground(): Promise<boolean> {
	try {
		const staged = await invoke<StagedUpdate | null>("auto_update_stage");
		if (staged) useAppStore.getState().setStagedUpdate(staged);
		return true;
	} catch (err) {
		console.warn("[Updater] Background download failed:", err);
		return false;
	}
}

/** Looks for a release on launch and periodically, even when staging fails. */
export async function checkForUpdatesInBackground(): Promise<void> {
	const autoUpdate = await loadSettings()
		.then((settings) => settings.autoUpdate)
		.catch(() => false);
	if (useAppStore.getState().stagedUpdate) return;
	// Dev builds keep the manual flow: staging is a no-op in Rust there.
	if (autoUpdate && import.meta.env.PROD && (await stageUpdateInBackground())) return;
	try {
		const update = await check();
		publishAvailability(update !== null);
		await update?.close();
	} catch (err) {
		console.warn("[Updater] Background check failed:", err);
	}
}
