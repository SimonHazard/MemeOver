import { NbButton } from "@memeover/ui/components/branded/nb-button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@memeover/ui/components/ui/dialog";
import { SPRING_MEDIA_POP } from "@memeover/ui/lib/motion";
import { NB_SHADOW_MD } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { emit } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { Store } from "@tauri-apps/plugin-store";
import { motion, useReducedMotion } from "framer-motion";
import { ExternalLink, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { loadSettings } from "@/shared/settings";
import { useAppStore } from "@/shared/store";
import { decideWhatsNew, releaseKeysBetween, WHATS_NEW_SEEN_KEY } from "@/shared/whats-new";
import { useAppVersion } from "../hooks/use-app-version";
import { isFirstInstall } from "../onboarding-state";

const CHANGELOG_URL = {
	en: "https://memeover.app/changelog/",
	fr: "https://memeover.app/fr/changelog/",
} as const;

interface ReleaseNote {
	title: string;
	items: string[];
}

async function loadSeenVersion() {
	const store = await Store.load("whats-new.json");
	const saved = await store.get<string>(WHATS_NEW_SEEN_KEY);
	if (saved) return saved;

	const legacy = localStorage.getItem(WHATS_NEW_SEEN_KEY);
	if (legacy) await saveSeenVersion(legacy);
	return legacy;
}

async function saveSeenVersion(version: string) {
	const store = await Store.load("whats-new.json");
	const saved = (await store.get<string>(WHATS_NEW_SEEN_KEY)) ?? null;
	// Opening the notes after a downgrade must not overwrite the latest acknowledgement.
	if (decideWhatsNew(version, saved, true).show) {
		await store.set(WHATS_NEW_SEEN_KEY, version);
	} else if (saved !== version) {
		return;
	}
	await store.save();
}

function useReleaseNotes(): Record<string, ReleaseNote> {
	const { t } = useTranslation();
	const notes = t("whatsNew.releases", { returnObjects: true });
	return notes && typeof notes === "object" ? (notes as Record<string, ReleaseNote>) : {};
}

/** The version the dialog is about, as a sticker: it pops in like media on the overlay. */
function VersionSticker({ version }: { version: string }) {
	const reduced = useReducedMotion();
	return (
		<motion.span
			initial={reduced ? { opacity: 0 } : { scale: 0.3, rotate: -2 }}
			animate={reduced ? { opacity: 1 } : { scale: 1, rotate: -2 }}
			transition={reduced ? { duration: 0.12 } : { ...SPRING_MEDIA_POP, delay: 0.08 }}
			className={cn(
				"inline-block -rotate-2 self-start border-2 border-foreground bg-primary-400 px-3 py-1 font-display text-2xl tracking-wide text-black",
				NB_SHADOW_MD,
			)}
		>
			v{version}
		</motion.span>
	);
}

export function WhatsNewDialog({
	open,
	onOpenChange,
	current,
	since,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	current: string;
	/** null lists every note up to `current`. */
	since: string | null;
}) {
	const { t, i18n } = useTranslation();
	const notes = useReleaseNotes();
	const [acknowledging, setAcknowledging] = useState(false);

	async function acknowledge() {
		setAcknowledging(true);
		try {
			await saveSeenVersion(current);
			onOpenChange(false);
		} catch {
			toast.error(t("whatsNew.saveError"));
		} finally {
			setAcknowledging(false);
		}
	}
	const keys = releaseKeysBetween(Object.keys(notes), current, since);
	const language = i18n.language.startsWith("fr") ? "fr" : "en";

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent closeLabel={t("connection.close")} className="gap-5 sm:max-w-lg">
				<DialogHeader className="gap-3">
					<VersionSticker version={current} />
					<DialogTitle className="text-lg">{t("whatsNew.title")}</DialogTitle>
					<DialogDescription>
						{since === null ? t("whatsNew.recent") : t("whatsNew.sinceUpdate")}
					</DialogDescription>
				</DialogHeader>

				<div className="-mx-6 max-h-[min(20rem,50vh)] overflow-y-auto border-y-2 border-foreground px-6">
					{keys.map((key) => {
						const note = notes[key];
						return (
							<section
								key={key}
								aria-labelledby={`whats-new-${key}`}
								className="space-y-2.5 border-b-2 border-dashed border-foreground/25 py-4 last:border-b-0"
							>
								<h3 id={`whats-new-${key}`} className="flex items-baseline gap-2">
									<span className="shrink-0 border-2 border-foreground px-1.5 font-display text-xs tracking-wide tabular-nums">
										v{key.replace(/_/g, ".")}
									</span>
									<span className="font-display text-sm tracking-wide">{note.title}</span>
								</h3>
								<ul className="space-y-1.5">
									{note.items.map((item) => (
										<li
											key={item}
											className="relative pl-4 text-sm leading-relaxed before:absolute before:top-[0.6em] before:left-0 before:size-1.5 before:bg-primary-500 before:outline-1 before:outline-foreground"
										>
											{item}
										</li>
									))}
								</ul>
							</section>
						);
					})}
				</div>

				<DialogFooter className="gap-2 sm:gap-2">
					<NbButton
						variant="outline"
						size="sm"
						onClick={() =>
							void openUrl(CHANGELOG_URL[language]).catch(() =>
								toast.error(t("whatsNew.linkError")),
							)
						}
					>
						<ExternalLink className="size-3.5" aria-hidden="true" />
						{t("whatsNew.fullChangelog")}
					</NbButton>
					<NbButton size="sm" onClick={acknowledge} disabled={acknowledging}>
						{t("whatsNew.close")}
					</NbButton>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

/** Announces unread notes once per launch, until the installed version is acknowledged. */
export function WhatsNewOnUpdate() {
	const { i18n } = useTranslation();
	const current = useAppVersion();
	const { data: guildId } = useQuery({
		queryKey: ["settings"],
		queryFn: loadSettings,
		select: (settings) => settings.guildId,
	});
	const checkedVersion = useRef<string | null>(null);
	const [announcement, setAnnouncement] = useState<{ since: string | null; open: boolean } | null>(
		null,
	);

	useEffect(() => {
		if (!current || guildId === undefined || checkedVersion.current === current) return;
		let cancelled = false;

		async function check(version: string, savedGuildId: string) {
			const seen = await loadSeenVersion().catch(() => localStorage.getItem(WHATS_NEW_SEEN_KEY));
			if (cancelled) return;
			checkedVersion.current = version;
			if (isFirstInstall({ guildId: savedGuildId })) {
				await saveSeenVersion(version);
				return;
			}
			const decision = decideWhatsNew(version, seen, true);
			if (!decision.show || useAppStore.getState().whatsNewDismissed) return;
			const notes = i18n.t("whatsNew.releases", { returnObjects: true });
			const keys = notes && typeof notes === "object" ? Object.keys(notes) : [];
			if (releaseKeysBetween(keys, version, decision.since).length > 0) {
				setAnnouncement({ since: decision.since, open: true });
			}
		}

		void check(current, guildId).catch(() => {});
		return () => {
			cancelled = true;
		};
	}, [current, guildId, i18n]);

	if (!current || !announcement) return null;
	// Let the dialog finish its exit before its content is removed.
	return (
		<WhatsNewDialog
			open={announcement.open}
			current={current}
			since={announcement.since}
			onOpenChange={(open) => {
				setAnnouncement((current) => current && { ...current, open });
				// Closing settings destroys this page. The native snapshot remembers it for this launch.
				if (!open) void emit("whats-new-dismissed", true);
			}}
		/>
	);
}

/** Settings page entry point: lists every note up to the installed version. */
export function WhatsNewButton() {
	const { t } = useTranslation();
	const current = useAppVersion();
	const [open, setOpen] = useState(false);
	return (
		<>
			<NbButton variant="outline" size="sm" disabled={!current} onClick={() => setOpen(true)}>
				<Sparkles className="size-3.5" aria-hidden="true" />
				{t("whatsNew.open")}
			</NbButton>
			{current && (
				<WhatsNewDialog open={open} onOpenChange={setOpen} current={current} since={null} />
			)}
		</>
	);
}
