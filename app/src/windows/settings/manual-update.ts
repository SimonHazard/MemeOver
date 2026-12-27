import type { Update } from "@tauri-apps/plugin-updater";
import { create } from "zustand";
import { pageWork } from "./settings-close";

export interface UpdateMeta {
	version: string;
	currentVersion: string;
	body: string | null;
	date: string | null;
}

/** Tells what failed: each phase has its own message in `updater.errors`. */
export interface UpdateFailure {
	status: "error";
	phase: "check" | "download" | "install";
}

export function updateFailure(phase: UpdateFailure["phase"], error: unknown): UpdateFailure {
	console.warn(`[Updater] ${phase} failed:`, error);
	return { status: "error", phase };
}

export type ManualUpdate =
	| ({ status: "downloading"; progress: number } & UpdateMeta)
	| ({ status: "ready-to-install"; update: Pick<Update, "install"> } & UpdateMeta)
	| UpdateFailure;

// The downloaded bytes belong to this WebView. Keep the handle across route changes.
export const useManualUpdate = create<ManualUpdate | null>(() => null);
pageWork.add(() => {
	const status = useManualUpdate.getState()?.status;
	return status === "downloading" || status === "ready-to-install";
});

export async function downloadManualUpdate(
	update: Pick<Update, "download" | "install">,
	meta: UpdateMeta,
) {
	if (useManualUpdate.getState()) return;
	let downloaded = 0;
	let total = 0;
	useManualUpdate.setState({ ...meta, status: "downloading", progress: 0 }, true);
	try {
		await update.download((event) => {
			if (event.event === "Started") total = event.data.contentLength ?? 0;
			if (event.event === "Progress") {
				downloaded += event.data.chunkLength;
				const progress = total > 0 ? Math.round((downloaded / total) * 100) : 0;
				useManualUpdate.setState(
					(prev) => (prev?.status === "downloading" ? { ...prev, progress } : prev),
					true,
				);
			}
		});
		// The plugin attaches the bytes after the Finished event, before resolving.
		useManualUpdate.setState({ ...meta, status: "ready-to-install", update }, true);
	} catch (err) {
		useManualUpdate.setState(updateFailure("download", err), true);
	}
}
