import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Alert, AlertDescription } from "@memeover/ui/components/ui/alert";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { cn } from "@memeover/ui/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { RefreshCw } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AutoHeight } from "@/components/motion/auto-height";
import { CopyButton } from "@/components/motion/copy-button";
import type { DiscordGuild, DiscordLogin } from "./use-discord-login";
import "./discord-panel.css";

const SETUP_COMMAND = "/memeover setup";
// Outline buttons sit on the violet panel, so they take the card surface in both themes.
const ON_PANEL = "bg-card text-card-foreground hover:bg-accent dark:bg-card dark:hover:bg-accent";
// Same spring as the tab pill: the marker glides to the server that now feeds the overlay.
const MARKER_SPRING = { type: "spring", duration: 0.3, bounce: 0.15 } as const;

const errorKeys = new Map<string, `discordLogin.${string}`>([
	["access_denied", "discordLogin.errorDenied"],
	["disabled", "discordLogin.disabled"],
	["expired", "discordLogin.errorExpired"],
	["invalid_return", "discordLogin.errorExpired"],
	["session_expired", "discordLogin.errorSessionExpired"],
	["not_member", "discordLogin.errorNotMember"],
	["needs_setup", "discordLogin.errorNeedsSetup"],
	["rate_limited", "discordLogin.errorBusy"],
	["discord_unavailable", "discordLogin.errorDiscord"],
	["service_unavailable", "discordLogin.errorUnavailable"],
	["storage", "discordLogin.errorStorage"],
]);

type View = "checking" | "unavailable" | "signedOut" | "waiting" | "signedIn";

function viewOf(discord: DiscordLogin): View {
	if (discord.login) return "waiting";
	if (discord.status === "signed_in") return "signedIn";
	if (discord.status === "available" || discord.status === "legacy_session") return "signedOut";
	if (discord.status === "disabled" || discord.error) return "unavailable";
	return "checking";
}

export function DiscordPanel({
	discord,
	savedGuildId,
	saving,
}: {
	discord: DiscordLogin;
	savedGuildId?: string;
	saving: boolean;
}) {
	const { t } = useTranslation();
	const reduced = useReducedMotion() === true;
	const view = viewOf(discord);
	const busy = saving || discord.action !== null;

	async function unlink(button: HTMLButtonElement) {
		if (discord.action === "logout") return;
		const hadFocus = document.activeElement === button;
		const unlinked = await discord.logout(() => {
			if (
				!hadFocus ||
				(document.activeElement !== button && document.activeElement !== document.body)
			)
				return;
			const tabId = button.closest('[role="tabpanel"]')?.getAttribute("aria-labelledby");
			if (tabId) document.getElementById(tabId)?.focus();
		});
		if (unlinked) toast.success(t("discordLogin.unlinked"));
	}

	// Rows deal themselves in only right after a sign-in. Ordinary loads show them at once.
	const [arrival, setArrival] = useState({ view, staggered: false });
	if (arrival.view !== view) {
		setArrival({ view, staggered: arrival.view === "waiting" && view === "signedIn" });
	}
	// The message stays readable while its alert fades out.
	const [shownError, setShownError] = useState(discord.error);
	if (discord.error && discord.error !== shownError) setShownError(discord.error);

	return (
		<AutoHeight className="font-text" contentClassName="flex flex-col gap-3">
			<AnimatePresence initial={false}>
				{discord.error && (
					<motion.div
						key="error"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1, transition: { duration: DURATION.popover, ease: EASE_OUT } }}
						exit={{ opacity: 0, transition: { duration: DURATION.exit, ease: EASE_OUT } }}
					>
						<Alert variant="destructive" className="border-2 border-foreground">
							<AlertDescription>
								{t(errorKeys.get(shownError ?? "") ?? "discordLogin.errorUnavailable")}
							</AlertDescription>
						</Alert>
					</motion.div>
				)}
			</AnimatePresence>
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.div
					key={view}
					initial={{ opacity: 0, y: reduced ? 0 : 8 }}
					animate={{
						opacity: 1,
						y: 0,
						transition: { duration: reduced ? DURATION.reduced : 0.2, ease: EASE_OUT },
					}}
					exit={{ opacity: 0, transition: { duration: DURATION.exit, ease: EASE_OUT } }}
				>
					{view === "checking" && <Checking />}
					{view === "unavailable" && (
						<div className="flex flex-wrap items-center justify-between gap-3">
							{discord.status === "disabled" && (
								<p className="min-w-0 flex-1 basis-60 text-sm">{t("discordLogin.disabled")}</p>
							)}
							<NbButton
								type="button"
								size="sm"
								variant="outline"
								className={ON_PANEL}
								onClick={() => void discord.loadStatus()}
								disabled={busy}
							>
								{t("discordLogin.retry")}
							</NbButton>
						</div>
					)}
					{view === "signedOut" && (
						<div className="flex flex-col gap-3">
							{discord.status === "legacy_session" && !discord.error && (
								<Alert role="status" className="border-2 border-foreground">
									<AlertDescription className="text-card-foreground">
										{t("discordLogin.legacySession")}
									</AlertDescription>
								</Alert>
							)}
							<div className="flex items-start gap-3">
								<DiscordMark className="mt-0.5 size-7 shrink-0" />
								<div className="min-w-0">
									<h3 className="font-display text-base leading-snug tracking-wide">
										{t("discordLogin.title")}
									</h3>
									<p className="mt-1 text-sm text-white/85">{t("discordLogin.officialBot")}</p>
								</div>
							</div>
							<div>
								<NbButton
									type="button"
									size="lg"
									onClick={() => void discord.start()}
									disabled={busy}
								>
									{t("discordLogin.continue")}
								</NbButton>
							</div>
						</div>
					)}
					{view === "waiting" && (
						<div className="flex flex-wrap items-center justify-between gap-3">
							<div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
								<span className="discord-wait" aria-hidden="true">
									<span />
									<span />
									<span />
								</span>
								<p role="status" className="min-w-0 text-sm">
									{t(
										discord.login === "waiting" ? "discordLogin.waiting" : "discordLogin.starting",
									)}
								</p>
							</div>
							<NbButton
								type="button"
								size="sm"
								variant="outline"
								className={ON_PANEL}
								onClick={discord.cancel}
							>
								{t("discordLogin.cancel")}
							</NbButton>
						</div>
					)}
					{view === "signedIn" && (
						<SignedIn
							discord={discord}
							savedGuildId={savedGuildId}
							busy={busy}
							reduced={reduced}
							staggered={arrival.staggered}
							onUnlink={unlink}
						/>
					)}
				</motion.div>
			</AnimatePresence>
		</AutoHeight>
	);
}

function Checking() {
	const { t } = useTranslation();
	return (
		<div role="status" className="flex flex-col gap-2">
			<span className="sr-only">{t("discordLogin.checking")}</span>
			<span className="h-5 w-2/3 rounded-sm bg-white/20 motion-safe:animate-pulse" />
			<span className="h-4 w-full rounded-sm bg-white/20 motion-safe:animate-pulse" />
			<span className="mt-1 h-10 w-56 rounded-md bg-white/20 motion-safe:animate-pulse" />
		</div>
	);
}

function SignedIn({
	discord,
	savedGuildId,
	busy,
	reduced,
	staggered,
	onUnlink,
}: {
	discord: DiscordLogin;
	savedGuildId?: string;
	busy: boolean;
	reduced: boolean;
	staggered: boolean;
	onUnlink: (button: HTMLButtonElement) => Promise<void>;
}) {
	const { t } = useTranslation();
	const [requested, setRequested] = useState<string | null>(null);
	const connecting = discord.action === "connect" ? requested : null;
	const loading = discord.action === "load" || discord.action === "refresh";
	const name = discord.account?.name;

	return (
		<div className="flex flex-col gap-3">
			<div className="flex flex-wrap items-center gap-x-3 gap-y-2">
				<Monogram label={name ?? "?"} className="rounded-full bg-primary-300" />
				<p className="min-w-0 flex-1 basis-32 leading-tight">
					<span className="block text-xs opacity-85">{t("discordLogin.accountLabel")}</span>
					{name && <span className="block truncate font-semibold">{name}</span>}
				</p>
				<div className="flex items-center gap-2">
					<NbButton
						type="button"
						size="icon-sm"
						variant="outline"
						className={ON_PANEL}
						aria-label={t("discordLogin.refresh")}
						title={t("discordLogin.refresh")}
						onClick={discord.refresh}
						disabled={busy}
					>
						<RefreshCw
							aria-hidden="true"
							className={cn(discord.action === "refresh" && "motion-safe:animate-spin")}
						/>
					</NbButton>
					<NbButton
						type="button"
						size="sm"
						variant="destructive"
						className="dark:bg-red-600 dark:hover:bg-red-700"
						aria-disabled={discord.action === "logout" || undefined}
						disabled={busy && discord.action !== "logout"}
						onClick={(event) => void onUnlink(event.currentTarget)}
					>
						{t("discordLogin.logout")}
					</NbButton>
				</div>
			</div>

			<div className="overflow-hidden rounded-md border-2 border-foreground bg-card text-card-foreground">
				{loading && (
					<p role="status" className="sr-only">
						{t("discordLogin.loadingGuilds")}
					</p>
				)}
				{discord.guilds.length > 0 ? (
					<ul aria-label={t("discordLogin.guilds")} className="divide-y-2 divide-foreground/10">
						{discord.guilds.map((guild, index) => (
							<motion.li
								key={guild.id}
								className="relative"
								initial={{ opacity: 0, y: reduced || !staggered ? 0 : 8 }}
								animate={{
									opacity: 1,
									y: 0,
									transition: {
										duration: reduced ? DURATION.reduced : 0.2,
										ease: EASE_OUT,
										delay: staggered && !reduced ? 0.06 + Math.min(index, 6) * 0.04 : 0,
									},
								}}
							>
								<GuildRow
									guild={guild}
									current={guild.id === savedGuildId && guild.status === "ready"}
									connecting={connecting === guild.id}
									disabled={busy}
									reduced={reduced}
									onConnect={() => {
										setRequested(guild.id);
										discord.connect(guild.id);
									}}
								/>
							</motion.li>
						))}
					</ul>
				) : loading ? (
					<div aria-hidden="true" className="divide-y-2 divide-foreground/10">
						{[0, 1].map((row) => (
							<div key={row} className="flex items-center gap-3 p-2.5">
								<span className="size-9 rounded-md bg-accent motion-safe:animate-pulse" />
								<span className="h-4 w-40 rounded-sm bg-accent motion-safe:animate-pulse" />
							</div>
						))}
					</div>
				) : (
					!discord.error && (
						<p role="status" className="p-3 text-sm">
							{t("discordLogin.empty")}
						</p>
					)
				)}
			</div>

			<p className="text-xs opacity-85">{t("discordLogin.refreshHint")}</p>
		</div>
	);
}

function GuildRow({
	guild,
	current,
	connecting,
	disabled,
	reduced,
	onConnect,
}: {
	guild: DiscordGuild;
	current: boolean;
	connecting: boolean;
	disabled: boolean;
	reduced: boolean;
	onConnect: () => void;
}) {
	const { t } = useTranslation();
	const ready = guild.status === "ready";
	let action: ReactNode = null;
	if (ready) {
		action = (
			<NbButton
				type="button"
				size="sm"
				variant={current ? "outline" : "default"}
				className="shrink-0"
				disabled={disabled}
				aria-label={t(current ? "discordLogin.reconnectNamed" : "discordLogin.connectNamed", {
					name: guild.name,
				})}
				onClick={onConnect}
			>
				{connecting
					? t("discordLogin.connecting")
					: t(current ? "discordLogin.reconnect" : "discordLogin.connect")}
			</NbButton>
		);
	} else if (guild.canManage) {
		action = <CopyButton value={SETUP_COMMAND} label={t("discordLogin.copyCommand")} />;
	}

	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-2.5">
			{current && (
				<motion.span
					layoutId="discord-current-guild"
					transition={reduced ? { duration: 0 } : MARKER_SPRING}
					className="absolute inset-0 bg-primary-400/25"
				/>
			)}
			<Monogram
				label={guild.name}
				className={cn("relative rounded-md", tileColor(guild.id), !ready && "opacity-60")}
			/>
			<div className="relative min-w-0 flex-1 basis-40">
				<p className="flex flex-wrap items-center gap-x-2 gap-y-1">
					<span className="min-w-0 font-semibold wrap-anywhere">{guild.name}</span>
					{current && (
						<NbBadge className="bg-primary-400 px-1.5 py-0 text-[0.65rem] text-black">
							{t("discordLogin.current")}
						</NbBadge>
					)}
					{!ready && (
						<NbBadge variant="outline" className="px-1.5 py-0 text-[0.65rem]">
							{t("discordLogin.needsSetup")}
						</NbBadge>
					)}
				</p>
				{!ready && (
					<p className="mt-0.5 text-xs text-muted-foreground">
						{t(guild.canManage ? "discordLogin.setupManager" : "discordLogin.setupMember")}
					</p>
				)}
			</div>
			{action && <div className="relative">{action}</div>}
		</div>
	);
}

// Discord gives the app names only, so servers and the account get a lettered tile.
export function Monogram({ label, className }: { label: string; className?: string }) {
	const words = label.trim().split(/\s+/).filter(Boolean).slice(0, 2);
	const letters = words.map((word) => Array.from(word)[0]).join("") || "?";
	return (
		<span
			aria-hidden="true"
			className={cn(
				"flex size-9 shrink-0 items-center justify-center border-2 border-foreground font-display text-xs text-black uppercase",
				className,
			)}
		>
			{letters}
		</span>
	);
}

const TILE_COLORS = [
	"bg-primary-300",
	"bg-secondary-200",
	"bg-base-200",
	"bg-primary-100",
	"bg-secondary-300",
] as const;

export function tileColor(id: string) {
	let hash = 0;
	for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return TILE_COLORS[hash % TILE_COLORS.length];
}

export function DiscordMark({ className }: { className?: string }) {
	return (
		<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
			<path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
		</svg>
	);
}
