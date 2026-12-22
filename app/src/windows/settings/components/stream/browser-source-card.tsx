import {
	NbAccordion,
	NbAccordionContent,
	NbAccordionItem,
	NbAccordionTrigger,
} from "@memeover/ui/components/branded/nb-accordion";
import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { NbSwitch } from "@memeover/ui/components/branded/nb-switch";
import { Input } from "@memeover/ui/components/ui/input";
import { Label } from "@memeover/ui/components/ui/label";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@memeover/ui/components/ui/select";
import { Separator } from "@memeover/ui/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@memeover/ui/components/ui/toggle-group";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { NB_TOGGLE_ITEM } from "@memeover/ui/lib/nb-classes";
import { useQuery } from "@tanstack/react-query";
import { relaunch } from "@tauri-apps/plugin-process";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Eye, EyeOff, Info, MonitorPlay, RotateCcw, TriangleAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Collapsible } from "@/components/motion/collapsible";
import { CopyButton } from "@/components/motion/copy-button";
import {
	type BrowserSourceProfileChoice,
	browserSourceNeedsRestart,
	browserSourceOrigin,
	buildBrowserSourceUrl,
	maskBrowserSourceUrl,
	resolveBrowserSourceProfile,
	type SourceConnection,
} from "@/shared/browser-source";
import { SURPRISE_PROFILE_ID, withBuiltInProfiles } from "@/shared/built-in-profiles";
import { loadOverlayProfiles } from "@/shared/profiles";
import { overlayReferenceSize } from "@/shared/stream-controls";
import type { Settings } from "@/shared/types";
import { useBrowserSourceControls } from "./use-browser-source-controls";
import { useSourceConnection } from "./use-source-connection";

// ─── Sub-components ───────────────────────────────────────────────────────────

function Notice({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "warn" }) {
	const Icon = tone === "warn" ? TriangleAlert : Info;
	return (
		<p
			className={`flex gap-2 text-xs font-text ${tone === "warn" ? "text-destructive" : "text-muted-foreground"}`}
		>
			<Icon className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
			<span>{children}</span>
		</p>
	);
}

function RestartNotice() {
	const { t } = useTranslation();
	return (
		<div className="flex flex-wrap items-center justify-between gap-2 border-2 border-foreground p-3">
			<p className="text-xs font-text">{t("stream.browserSource.restartNotice")}</p>
			<NbButton
				size="sm"
				variant="outline"
				onClick={() => {
					relaunch().catch(() => toast.error(t("stream.browserSource.restartError")));
				}}
			>
				<RotateCcw className="size-3.5" aria-hidden="true" />
				{t("stream.browserSource.restartNow")}
			</NbButton>
		</div>
	);
}

/** What the page last reported, so problems invisible on stream show up here. */
function SourceConnectionNotice({
	connection,
	streamOnly,
}: {
	connection: SourceConnection;
	streamOnly: boolean;
}) {
	const { t } = useTranslation();
	const healthy = connection === "connected" || (connection === "waiting" && !streamOnly);
	return (
		<div role="status">
			<Notice tone={healthy ? "muted" : "warn"}>
				{t(`stream.browserSource.connection.${connection}`)}
			</Notice>
		</div>
	);
}

function BrowserSourceLink({ settings, runningPort }: { settings: Settings; runningPort: number }) {
	const { t, i18n } = useTranslation();
	const reduced = useReducedMotion() === true;
	const [revealed, setRevealed] = useState(false);
	const [choice, setChoice] = useState<BrowserSourceProfileChoice>("current");
	const { data: savedProfiles = [] } = useQuery({
		queryKey: ["overlayProfiles"],
		queryFn: loadOverlayProfiles,
	});
	const profiles = withBuiltInProfiles(savedProfiles);
	const { data: referenceSize = null } = useQuery({
		queryKey: ["overlayReferenceSize", settings.overlayMonitor],
		queryFn: () => overlayReferenceSize(settings.overlayMonitor),
		staleTime: 0,
	});

	// `tauri dev` loads the frontend from Vite, not from embedded assets: in a debug
	// build the plugin would serve a stale `app/dist`. Point the browser at Vite instead.
	const origin = import.meta.env.DEV ? window.location.origin : browserSourceOrigin(runningPort);
	const url = buildBrowserSourceUrl({
		origin,
		guildId: settings.guildId,
		token: settings.token,
		wsUrl: settings.wsUrl,
		clientId: settings.clientId,
		followDisplay: choice === "current",
		profile: resolveBrowserSourceProfile(choice, settings, profiles),
		mutedAuthors: settings.mutedAuthors,
		hideAnonymous: settings.hideAnonymous,
		referenceSize,
		language: i18n.language === "en" ? "en" : "fr",
	});
	const profileItems = [
		{ value: "current", label: t("stream.browserSource.profileCurrent") },
		...profiles.map(({ id, name }) => ({
			value: id,
			label: id === SURPRISE_PROFILE_ID ? t("display.surprise") : name,
		})),
		{ value: "defaults", label: t("stream.browserSource.profileDefaults") },
	];

	return (
		<div className="space-y-3">
			<div className="flex flex-col gap-2">
				<Label htmlFor="browser-source-url" className="font-display tracking-wide text-xs">
					{t("stream.browserSource.urlLabel")}
				</Label>
				<div className="flex gap-2">
					<Input
						id="browser-source-url"
						readOnly
						value={revealed ? url : maskBrowserSourceUrl(url)}
						className="font-mono text-xs"
						// Selecting the mask would let Ctrl+C copy a link that cannot work.
						onFocus={(event) => {
							if (revealed) event.currentTarget.select();
						}}
						onCopy={(event) => {
							if (revealed) return;
							event.preventDefault();
							event.clipboardData.setData("text/plain", url);
						}}
					/>
					<NbButton
						size="icon"
						variant="outline"
						aria-label={t(
							revealed ? "stream.browserSource.hideUrl" : "stream.browserSource.showUrl",
						)}
						onClick={() => setRevealed((value) => !value)}
					>
						<span className="relative size-4" aria-hidden="true">
							<AnimatePresence mode="popLayout" initial={false}>
								<motion.span
									key={revealed ? "hide" : "show"}
									className="inline-flex items-center justify-center"
									initial={{
										opacity: 0,
										scale: reduced ? 1 : 0.8,
										filter: reduced ? "none" : "blur(2px)",
									}}
									animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
									exit={{
										opacity: 0,
										scale: reduced ? 1 : 0.8,
										filter: reduced ? "none" : "blur(2px)",
									}}
									transition={{ type: "spring", duration: 0.18, bounce: 0 }}
								>
									{revealed ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
								</motion.span>
							</AnimatePresence>
						</span>
					</NbButton>
				</div>
			</div>

			<div className="flex flex-wrap items-end justify-between gap-3">
				<div className="flex min-w-48 flex-1 flex-col gap-2">
					<Label htmlFor="browser-source-profile" className="font-display tracking-wide text-xs">
						{t("stream.browserSource.profileLabel")}
					</Label>
					<Select
						items={profileItems}
						value={choice}
						onValueChange={(value) => setChoice(value as BrowserSourceProfileChoice)}
					>
						<SelectTrigger id="browser-source-profile" className="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{profileItems.map(({ value, label }) => (
									<SelectItem key={value} value={value}>
										{label}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				</div>
				<CopyButton value={url} label={t("stream.browserSource.copyUrl")} size="default" />
			</div>

			<Notice tone="warn">{t("stream.browserSource.secretWarning")}</Notice>
			<Notice>{t("stream.browserSource.linkScope")}</Notice>
		</div>
	);
}

/** Reference steps, folded so the card stays short once the source is set up. */
function RecommendedSourceSettings() {
	const { t } = useTranslation();
	return (
		<NbAccordion>
			<NbAccordionItem value="software">
				<NbAccordionTrigger>{t("stream.browserSource.softwareTitle")}</NbAccordionTrigger>
				<NbAccordionContent className="pb-3">
					<ul className="list-disc space-y-1.5 pl-5 text-sm font-text leading-relaxed">
						<li>{t("stream.browserSource.softwareAdd")}</li>
						<li>{t("stream.browserSource.softwareSize")}</li>
						<li>{t("stream.browserSource.softwareKeepRunning")}</li>
						<li>{t("stream.browserSource.softwareAudio")}</li>
						<li>{t("stream.browserSource.softwareMonitor")}</li>
						<li>{t("stream.browserSource.softwareRefresh")}</li>
					</ul>
				</NbAccordionContent>
			</NbAccordionItem>
		</NbAccordion>
	);
}

// ─── Component ────────────────────────────────────────────────────────────────

export function BrowserSourceCard() {
	const { t } = useTranslation();
	const reduced = useReducedMotion() === true;
	const {
		settings,
		runningPort,
		startError,
		busy,
		portText,
		portValid,
		setPortDraft,
		toggle,
		commitPort,
		setDestination,
	} = useBrowserSourceControls();
	const serving = Boolean(
		settings?.browserSourceEnabled && runningPort === settings.browserSourcePort,
	);
	const connection = useSourceConnection(serving);

	if (!settings) return null;

	const enabled = settings.browserSourceEnabled;
	const streamOnly = settings.streamDestination === "stream";
	const needsRestart = browserSourceNeedsRestart(runningPort, settings);
	const hasCredentials = Boolean(settings.guildId && settings.token);
	const sourcePlaying = connection === "connected" || connection === "soundBlocked";
	const errorMessage =
		startError === "port_in_use"
			? t("stream.browserSource.portInUse", { port: settings.browserSourcePort })
			: startError === "unknown" || startError === "invalid_port"
				? t("stream.browserSource.startError")
				: null;

	// Setup order: switch, link and its status, then where memes go, then the reference steps.
	// The port is an advanced setting, kept last with the errors and restart it can cause.
	return (
		<NbCard data-browser-source-enabled={enabled || undefined}>
			<div className="space-y-4">
				<div>
					<div className="flex items-center justify-between gap-4">
						<h2 className="flex min-w-0 items-center gap-2.5 font-display text-base tracking-wide">
							<span className="memo-card-icon" aria-hidden="true">
								<MonitorPlay />
							</span>
							<Label htmlFor="browser-source-enabled" className="cursor-pointer">
								{t("stream.browserSource.title")}
							</Label>
						</h2>
						<NbSwitch
							id="browser-source-enabled"
							checked={enabled}
							disabled={busy}
							onCheckedChange={(checked) => void toggle(checked)}
						/>
					</div>
					<p className="text-sm font-text text-muted-foreground mt-1.5">
						{t("stream.browserSource.desc")}
					</p>
				</div>

				{serving && (
					<motion.div
						initial={{ opacity: 0, y: reduced ? 0 : 6 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: reduced ? DURATION.reduced : 0.18, ease: EASE_OUT }}
						className="space-y-4"
					>
						<Separator />
						{hasCredentials ? (
							<>
								<SourceConnectionNotice connection={connection} streamOnly={streamOnly} />
								<BrowserSourceLink settings={settings} runningPort={settings.browserSourcePort} />
							</>
						) : (
							<Notice>{t("stream.browserSource.missingCredentials")}</Notice>
						)}
					</motion.div>
				)}

				{enabled && (
					<motion.div
						initial={{ opacity: 0, y: reduced ? 0 : 6 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: reduced ? DURATION.reduced : 0.18, ease: EASE_OUT }}
						className="space-y-4"
					>
						<Separator />
						<section aria-labelledby="stream-destination-label" className="flex flex-col gap-2">
							<Label id="stream-destination-label" className="font-display tracking-wide text-xs">
								{t("stream.browserSource.destinationLabel")}
							</Label>
							<ToggleGroup
								value={[settings.streamDestination]}
								onValueChange={([value]) => {
									if (value === "both" || value === "stream") void setDestination(value);
								}}
								disabled={busy}
								aria-labelledby="stream-destination-label"
								aria-describedby="stream-destination-hint"
								className="flex-wrap"
							>
								<ToggleGroupItem value="both" className={NB_TOGGLE_ITEM}>
									{t("stream.browserSource.destinationBoth")}
								</ToggleGroupItem>
								<ToggleGroupItem value="stream" className={NB_TOGGLE_ITEM}>
									{t("stream.browserSource.destinationStream")}
								</ToggleGroupItem>
							</ToggleGroup>
							<p id="stream-destination-hint" className="text-xs font-text text-muted-foreground">
								{t("stream.browserSource.destinationHint")}
							</p>
							<Collapsible open={streamOnly && !sourcePlaying}>
								<Notice tone="warn">{t("stream.browserSource.streamOnlyNotice")}</Notice>
							</Collapsible>
						</section>
					</motion.div>
				)}

				{serving && <RecommendedSourceSettings />}

				{enabled && (
					<motion.div
						initial={{ opacity: 0, y: reduced ? 0 : 6 }}
						animate={{ opacity: 1, y: 0 }}
						transition={{ duration: reduced ? DURATION.reduced : 0.18, ease: EASE_OUT }}
						className="flex flex-col gap-2"
					>
						<Label htmlFor="browser-source-port" className="font-display tracking-wide text-xs">
							{t("stream.browserSource.portLabel")}
						</Label>
						<Input
							id="browser-source-port"
							type="number"
							inputMode="numeric"
							min={1024}
							max={65535}
							value={portText}
							disabled={busy}
							aria-invalid={!portValid}
							aria-describedby={portValid ? undefined : "browser-source-port-error"}
							onChange={(event) => setPortDraft(event.target.value)}
							onBlur={() => void commitPort()}
							onKeyDown={(event) => {
								if (event.key === "Enter") void commitPort();
							}}
							className="w-32 font-mono"
						/>
						<Collapsible open={!portValid}>
							<p
								id="browser-source-port-error"
								role="alert"
								className="text-xs text-destructive font-text"
							>
								{t("stream.browserSource.portInvalid")}
							</p>
						</Collapsible>
					</motion.div>
				)}

				<Collapsible open={Boolean(errorMessage)}>
					<div role="alert">
						<Notice tone="warn">{errorMessage}</Notice>
					</div>
				</Collapsible>
				<Collapsible open={needsRestart}>
					<RestartNotice />
				</Collapsible>
			</div>
		</NbCard>
	);
}
