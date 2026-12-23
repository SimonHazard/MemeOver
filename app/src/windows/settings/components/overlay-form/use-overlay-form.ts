import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { SURPRISE_LOOK } from "@/shared/built-in-profiles";
import { resolveOverlayProfileSettings } from "@/shared/profile-settings";
import { backupClassicOverlay } from "@/shared/profiles";
import { patchSettings } from "@/shared/settings";
import { OVERLAY_PROFILE_FIELDS, type OverlayProfileSettings, type Settings } from "@/shared/types";
import { useAppForm } from "./form-hook";
import { extractDefaults, type OverlaySettingsValues } from "./schema";

const isSurprise = ({ authorStyle }: Pick<Settings, "authorStyle">) =>
	authorStyle === SURPRISE_LOOK.authorStyle;

export function useOverlayForm(initialData: Settings) {
	const queryClient = useQueryClient();
	const { t } = useTranslation();

	// Persisted values are the comparison baseline for save and navigation guards.
	const [baseValues, setBaseValues] = useState<OverlaySettingsValues>(() =>
		extractDefaults(initialData),
	);

	async function persistOverlayValues(values: OverlaySettingsValues) {
		await patchSettings((s) => ({
			...s,
			...values,
			// Applying the look answers the offer, from the banner or from the profiles.
			offerSurpriseOverlay: s.offerSurpriseOverlay && !isSurprise(values),
		}));
	}

	const { mutateAsync: save, isPending: isSavePending } = useMutation({
		mutationFn: async (values: OverlaySettingsValues) => {
			await persistOverlayValues(values);
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			toast.success(t("toast.displaySaved"));
		},
		onError: () => {
			toast.error(t("toast.settingsError"));
		},
	});

	const { mutateAsync: apply, isPending: isApplyPending } = useMutation({
		mutationFn: async (values: OverlaySettingsValues) => {
			const previous = form.state.values;
			// The Classic profile always restores the display used before Surprise.
			const leavesClassic = isSurprise(values) && !isSurprise(previous);
			const undoBackup = leavesClassic ? await backupClassicOverlay(previous, true) : undefined;
			if (leavesClassic) void queryClient.invalidateQueries({ queryKey: ["overlayProfiles"] });
			await persistOverlayValues(values);
			return undoBackup;
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
		},
		onError: () => {
			toast.error(t("toast.settingsError"));
		},
	});

	// Not `apply`: going back to Surprise would replace the Classic backup with the undone profile.
	const { mutateAsync: undoApply, isPending: isUndoPending } = useMutation({
		mutationFn: async ({
			saved,
			undoBackup,
		}: {
			saved: OverlaySettingsValues;
			undoBackup?: () => Promise<void>;
		}) => {
			await persistOverlayValues(saved);
			await undoBackup?.();
		},
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			void queryClient.invalidateQueries({ queryKey: ["overlayProfiles"] });
		},
		onError: () => {
			toast.error(t("toast.settingsError"));
		},
	});

	const form = useAppForm({
		defaultValues: baseValues,
		onSubmit: async ({ value }) => {
			await save(value);
			const draft = form.state.values;
			setBaseValues(value);
			form.reset(value);
			// Preserve edits made while persistence was in flight.
			restoreDraft(draft, value);
		},
	});

	function restoreDraft(draft: OverlaySettingsValues, saved: OverlaySettingsValues) {
		for (const key of OVERLAY_PROFILE_FIELDS) {
			if (!Object.is(draft[key], saved[key])) form.setFieldValue(key, draft[key]);
		}
	}

	const { mutate: declineSurprise, isPending: isDeclining } = useMutation({
		mutationFn: () => patchSettings((s) => ({ ...s, offerSurpriseOverlay: false })),
		onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["settings"] }),
		onError: () => toast.error(t("toast.settingsError")),
	});

	async function saveAndApplyValues(values: OverlayProfileSettings) {
		const next = values as OverlaySettingsValues;
		const saved = baseValues;
		const draft = form.state.values;
		const undoBackup = await apply(next);
		setBaseValues(next);
		form.reset(next);
		/** Brings back what was saved, and what was not as unsaved changes. */
		return async function undo() {
			await undoApply({ saved, undoBackup });
			setBaseValues(saved);
			form.reset(saved);
			restoreDraft(draft, saved);
		};
	}

	function acceptSurprise() {
		// The mutation already reports a failure.
		saveAndApplyValues(resolveOverlayProfileSettings(SURPRISE_LOOK, form.state.values)).catch(
			() => {},
		);
	}

	return {
		form,
		acceptSurprise,
		declineSurprise,
		isPending: isDeclining || isSavePending || isApplyPending || isUndoPending,
		saveAndApplyValues,
	};
}
