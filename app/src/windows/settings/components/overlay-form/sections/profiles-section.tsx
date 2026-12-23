import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Input } from "@memeover/ui/components/ui/input";
import { Label } from "@memeover/ui/components/ui/label";
import { Separator } from "@memeover/ui/components/ui/separator";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Import, Save, Upload } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ConfirmActionButton } from "@/components/confirm-action-button";
import { AnimatedList } from "@/components/motion/animated-list";
import { isProfileInUse } from "@/shared/built-in-profiles";
import {
	pickOverlayProfileSettings,
	resolveOverlayProfileSettings,
	serializeOverlayProfile,
} from "@/shared/profile-settings";
import {
	createOverlayProfile,
	deleteOverlayProfile,
	importOverlayProfile,
	loadDisplayBackups,
	MAX_DISPLAY_BACKUPS,
	updateOverlayProfile,
} from "@/shared/profiles";
import type { OverlayProfile, OverlayProfileSettings } from "@/shared/types";
import { useOverlayProfiles } from "@/windows/settings/hooks/useOverlayProfiles";
import { OverlayDialog } from "../components/overlay-dialog";
import { useOverlayFormContext } from "../form-hook";

const PROFILE_NAME_MAX = 48;

interface ProfilesSectionProps {
	onApplyProfile: (settings: OverlayProfileSettings) => Promise<() => Promise<void>>;
}

function downloadProfile(profile: OverlayProfile) {
	const blob = new Blob([serializeOverlayProfile(profile)], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	const safeName = profile.name
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");
	link.href = url;
	link.download = `memeover-profile-${safeName || "overlay"}.json`;
	link.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function formatProfileDate(locale: string, value: number) {
	return new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	}).format(new Date(value));
}

/** A profile that can only be applied. */
function FixedProfile({
	name,
	hint,
	used,
	disabled,
	label,
	ariaLabel,
	onApply,
}: {
	name: string;
	hint?: string;
	used: boolean;
	disabled: boolean;
	label: string;
	ariaLabel: string;
	onApply: () => void;
}) {
	const { t } = useTranslation();
	return (
		<div className="flex flex-wrap items-center gap-3 rounded-md border bg-background/60 p-3">
			<div className="min-w-48 flex-1">
				<p className="flex flex-wrap items-center gap-2 font-medium">
					{name}
					{used && (
						<span className="rounded-full border border-foreground px-2 text-xs">
							{t("display.profile_current_style")}
						</span>
					)}
				</p>
				{hint && <p className="text-xs text-muted-foreground">{hint}</p>}
			</div>
			{!used && (
				<NbButton
					type="button"
					size="sm"
					disabled={disabled}
					aria-label={ariaLabel}
					onClick={onApply}
				>
					<Check data-icon="inline-start" aria-hidden="true" />
					{label}
				</NbButton>
			)}
		</div>
	);
}

interface ProfilesListProps {
	currentSettings: OverlayProfileSettings;
	/** Resolves with a function that undoes it. */
	onApplyProfile: (settings: OverlayProfileSettings) => Promise<() => Promise<void>>;
	/** Receives the toast that offers to undo it. */
	onApplied: (undoToast: string | number) => void;
}

function ProfilesList({ currentSettings, onApplyProfile, onApplied }: ProfilesListProps) {
	const queryClient = useQueryClient();
	const { i18n, t } = useTranslation();
	const [profileName, setProfileName] = useState("");
	const importInputRef = useRef<HTMLInputElement>(null);

	const { surprise, classic, own, isLoading } = useOverlayProfiles();
	const { data: backups = [] } = useQuery({
		queryKey: ["displayBackups"],
		queryFn: loadDisplayBackups,
	});

	const createMutation = useMutation({
		mutationFn: async () =>
			createOverlayProfile(profileName, pickOverlayProfileSettings(currentSettings)),
		onSuccess: (profile) => {
			setProfileName("");
			void queryClient.invalidateQueries({ queryKey: ["overlayProfiles"] });
			toast.success(t("toast.profileCreated", { name: profile.name }));
		},
		onError: () => toast.error(t("toast.profileCreateError")),
	});

	const updateMutation = useMutation({
		mutationFn: async (profile: OverlayProfile) =>
			updateOverlayProfile(profile.id, pickOverlayProfileSettings(currentSettings)),
		onSuccess: (profile) => {
			void queryClient.invalidateQueries({ queryKey: ["overlayProfiles"] });
			if (profile) toast.success(t("toast.profileUpdated", { name: profile.name }));
		},
		onError: () => toast.error(t("toast.profileUpdateError")),
	});

	const deleteMutation = useMutation({
		mutationFn: deleteOverlayProfile,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ["overlayProfiles"] });
			toast.success(t("toast.profileDeleted"));
		},
		onError: () => toast.error(t("toast.profileDeleteError")),
	});

	const importMutation = useMutation({
		mutationFn: importOverlayProfile,
		onSuccess: (profile) => {
			void queryClient.invalidateQueries({ queryKey: ["overlayProfiles"] });
			toast.success(t("toast.profileImported", { name: profile.name }));
		},
		onError: () => toast.error(t("toast.profileImportError")),
	});

	const applyMutation = useMutation({
		mutationFn: async (profile: OverlayProfile) => {
			const undo = await onApplyProfile(
				resolveOverlayProfileSettings(profile.settings, currentSettings),
			);
			return { profile, undo };
		},
		onSuccess: ({ profile, undo }) => {
			onApplied(
				toast.success(t("toast.profileApplied", { name: profile.name }), {
					duration: 10_000,
					action: {
						label: t("toast.profileUndo"),
						// The mutation behind it already reports a failure.
						onClick: () => void undo().catch(() => {}),
					},
				}),
			);
		},
		onError: () => toast.error(t("toast.profileApplyError")),
	});

	const trimmedName = profileName.trim();
	const canCreate = trimmedName.length > 0 && !createMutation.isPending;
	const isBusy =
		createMutation.isPending ||
		updateMutation.isPending ||
		deleteMutation.isPending ||
		importMutation.isPending ||
		applyMutation.isPending;

	const updatedLabel = useMemo(() => t("display.profile_updated"), [t]);

	async function handleImport(file: File | undefined) {
		if (!file) return;
		try {
			const text = await file.text();
			// Event handlers use mutate so errors are handled by onError, without
			// creating an unhandled rejected promise. Reset even after a bad import
			// so choosing the same file again triggers another change event.
			importMutation.mutate(text, {
				onSettled: () => {
					if (importInputRef.current) importInputRef.current.value = "";
				},
			});
		} catch {
			toast.error(t("toast.profileImportError"));
			if (importInputRef.current) importInputRef.current.value = "";
		}
	}

	return (
		<div className="flex flex-col gap-5">
			<section className="flex flex-col gap-3" aria-labelledby="built-in-profiles">
				<h3 id="built-in-profiles" className="font-display text-xs tracking-wide">
					{t("display.profile_built_in")}
				</h3>
				<p className="text-xs text-muted-foreground">{t("display.profile_built_in_hint")}</p>
				{[
					{ profile: surprise, hint: t("display.surprise_profile_hint") },
					{ profile: classic, hint: t("display.classic_hint") },
				].map(({ profile, hint }) => (
					<FixedProfile
						key={profile.id}
						name={profile.name}
						hint={hint}
						used={isProfileInUse(profile, currentSettings)}
						disabled={isBusy || isLoading}
						label={t("display.profile_apply")}
						ariaLabel={t("display.profile_apply_named", { name: profile.name })}
						onApply={() => applyMutation.mutate(profile)}
					/>
				))}
			</section>

			{backups.length > 0 && (
				<section className="flex flex-col gap-3" aria-labelledby="display-backups">
					<h3 id="display-backups" className="font-display text-xs tracking-wide">
						{t("display.backups")}
					</h3>
					<p className="text-xs text-muted-foreground">
						{t("display.backups_hint", { max: MAX_DISPLAY_BACKUPS })}
					</p>
					{backups.map((backup) => {
						const name = t("display.backup_name", {
							date: formatProfileDate(i18n.language, backup.createdAt),
						});
						return (
							<FixedProfile
								key={backup.id}
								name={name}
								used={isProfileInUse(backup, currentSettings)}
								disabled={isBusy}
								label={t("display.backup_restore")}
								ariaLabel={t("display.backup_restore_named", { name })}
								onApply={() => applyMutation.mutate({ ...backup, name })}
							/>
						);
					})}
				</section>
			)}

			<Separator />

			<h3 className="font-display text-xs tracking-wide">{t("display.profile_own")}</h3>
			<form
				className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"
				onSubmit={(event) => {
					event.preventDefault();
					createMutation.mutate();
				}}
			>
				<div className="flex flex-col gap-2">
					<Label htmlFor="profile-name" className="font-display text-xs tracking-wide">
						{t("display.profile_name")}
					</Label>
					<Input
						id="profile-name"
						name="profileName"
						autoComplete="off"
						maxLength={PROFILE_NAME_MAX}
						placeholder={t("display.profile_name_placeholder")}
						value={profileName}
						onChange={(e) => setProfileName(e.target.value)}
					/>
				</div>
				<div className="flex items-end gap-2">
					<NbButton type="submit" disabled={!canCreate}>
						<Save data-icon="inline-start" aria-hidden="true" />
						{t("display.profile_save")}
					</NbButton>
					<NbButton
						type="button"
						variant="outline"
						disabled={isBusy}
						onClick={() => importInputRef.current?.click()}
					>
						<Import data-icon="inline-start" aria-hidden="true" />
						{t("display.profile_import")}
					</NbButton>
					<input
						ref={importInputRef}
						type="file"
						name="profileImport"
						accept="application/json,.json"
						aria-label={t("display.profile_import")}
						className="hidden"
						onChange={(e) => void handleImport(e.target.files?.[0])}
					/>
				</div>
			</form>

			<AnimatedList
				items={own}
				itemKey={(profile) => profile.id}
				loading={isLoading}
				skeleton={
					<div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
						{t("display.profile_loading")}
					</div>
				}
				empty={
					<div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
						{t("display.profile_empty")}
					</div>
				}
				renderItem={(profile) => (
					<div key={profile.id} className="grid gap-3 rounded-md border bg-background/60 p-3">
						<div className="min-w-0">
							<p className="truncate font-medium">{profile.name}</p>
							<p className="text-xs text-muted-foreground">
								{updatedLabel}{" "}
								<span className="font-mono tabular-nums" translate="no">
									{formatProfileDate(i18n.language, profile.updatedAt)}
								</span>
							</p>
						</div>
						<div className="flex flex-wrap items-center gap-2">
							<NbButton
								type="button"
								size="sm"
								disabled={isBusy}
								onClick={() => applyMutation.mutate(profile)}
							>
								<Check data-icon="inline-start" aria-hidden="true" />
								{t("display.profile_apply")}
							</NbButton>
							<NbButton
								type="button"
								size="sm"
								variant="outline"
								disabled={isBusy}
								onClick={() => updateMutation.mutate(profile)}
							>
								<Upload data-icon="inline-start" aria-hidden="true" />
								{t("display.profile_update")}
							</NbButton>
							<NbButton
								type="button"
								size="sm"
								variant="outline"
								disabled={isBusy}
								onClick={() => downloadProfile(profile)}
							>
								<Download data-icon="inline-start" aria-hidden="true" />
								{t("display.profile_export")}
							</NbButton>
							<ConfirmActionButton
								disabled={isBusy}
								label={t("display.profile_delete")}
								ariaLabel={t("display.profile_delete_named", { name: profile.name })}
								title={t("display.profile_delete_title")}
								description={t("display.profile_delete_desc", { name: profile.name })}
								confirmLabel={t("display.profile_delete")}
								onConfirm={() => deleteMutation.mutate(profile.id)}
							/>
						</div>
					</div>
				)}
			/>
		</div>
	);
}

export function ProfilesSection({ onApplyProfile }: ProfilesSectionProps) {
	const form = useOverlayFormContext();
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const undoToast = useRef<string | number | undefined>(undefined);
	const dismissUndo = useCallback(() => {
		if (undoToast.current !== undefined) toast.dismiss(undoToast.current);
	}, []);
	// Undoing also resets this form. A form opened later would keep, then save, the undone profile.
	useEffect(() => dismissUndo, [dismissUndo]);

	return (
		<OverlayDialog
			open={open}
			onOpenChange={setOpen}
			title={t("display.group_profiles")}
			description={t("display.group_profiles_hint")}
			className="sm:max-w-xl"
			trigger={<NbButton type="button" variant="outline" size="sm" />}
			triggerContent={t("display.group_profiles")}
		>
			<form.Subscribe selector={(s) => pickOverlayProfileSettings(s.values)}>
				{(values) => (
					<ProfilesList
						currentSettings={values}
						onApplyProfile={(settings) => {
							// Only the last profile can be undone.
							dismissUndo();
							return onApplyProfile(settings);
						}}
						onApplied={(id) => {
							undoToast.current = id;
							setOpen(false);
						}}
					/>
				)}
			</form.Subscribe>
		</OverlayDialog>
	);
}
