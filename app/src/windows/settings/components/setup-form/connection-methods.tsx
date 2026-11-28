import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Collapsible } from "@/components/motion/collapsible";
import { DiscordMark, DiscordPanel } from "./discord-panel";
import {
	type DiscordConnection,
	type DiscordLogin,
	discordLoginExpected,
	rememberConnectionMethod,
	useDiscordLogin,
} from "./use-discord-login";

/** What sits above the classic form: the Discord panel, a quiet way to ask for it, or nothing. */
type DiscordSlot = "panel" | "invite" | "none";

export interface ConnectionMethodsState {
	discord: DiscordLogin;
	slot: DiscordSlot;
	classicOpen: boolean;
	/** True when the classic form is on screen, whether expanded by the person or by default. */
	classicShown: boolean;
	toggleClassic: () => void;
	askDiscord: () => void;
}

export function useConnectionMethods({
	official,
	classicInitiallyOpen,
	showWhileChecking,
	onConnect,
}: {
	/** A self-hosted connection reaches the official bot only after the person asks for it. */
	official: boolean;
	classicInitiallyOpen: boolean;
	/** Reserve the panel while the first check runs. Defaults to what the last check found. */
	showWhileChecking?: boolean;
	onConnect: (connection: DiscordConnection) => Promise<void>;
}): ConnectionMethodsState {
	const [asked, setAsked] = useState(false);
	const [expected] = useState(() => showWhileChecking ?? discordLoginExpected());
	const [classicOpen, setClassicOpen] = useState(classicInitiallyOpen);
	const enabled = official || asked;
	const discord = useDiscordLogin(enabled, async (connection) => {
		await onConnect(connection);
		rememberConnectionMethod("discord");
	});

	const usable =
		discord.login !== null || discord.status === "available" || discord.status === "signed_in";
	let slot: DiscordSlot = "none";
	if (!enabled) slot = "invite";
	else if (usable) slot = "panel";
	// A disabled or unreachable service stays out of the way unless the person expects it there.
	else if (discord.status === "disabled") slot = asked ? "panel" : "none";
	else if (asked || expected) slot = "panel";

	return {
		discord,
		slot,
		classicOpen,
		// The classic form never hides behind a panel that cannot connect anything.
		classicShown: slot !== "panel" || classicOpen || (!usable && discord.action === null),
		toggleClassic: () => setClassicOpen((open) => !open),
		askDiscord: () => setAsked(true),
	};
}

export function ConnectionMethods({
	methods,
	saving,
	savedGuildId,
	children,
}: {
	methods: ConnectionMethodsState;
	saving: boolean;
	savedGuildId?: string;
	/** The classic form, rendered exactly as it is without Discord sign-in. */
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const classicId = useId();
	const featured = methods.slot === "panel";

	return (
		<div className="flex flex-col">
			<Collapsible open={methods.slot === "invite"}>
				<div className="pb-4">
					<button
						type="button"
						onClick={methods.askDiscord}
						className="flex w-full cursor-pointer items-center gap-2 rounded-md border-2 border-dashed border-foreground/30 px-3 py-2 text-left font-text text-sm transition-[border-color,background-color] duration-150 ease-out hover:border-foreground/60 hover:bg-accent focus-visible:border-foreground focus-visible:outline-none"
					>
						<DiscordMark className="size-4 shrink-0 text-secondary-600 dark:text-secondary-300" />
						{t("discordLogin.useOfficial")}
					</button>
				</div>
			</Collapsible>

			<Collapsible open={featured}>
				<DiscordPanel discord={methods.discord} savedGuildId={savedGuildId} saving={saving} />
			</Collapsible>
			{/* Outside the collapsible, whose clipping would cut the focus outline. */}
			{featured && (
				<button
					type="button"
					aria-expanded={methods.classicShown}
					aria-controls={classicId}
					onClick={methods.toggleClassic}
					className="mt-4 flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
				>
					<span className="min-w-0">
						<span className="block font-display text-sm tracking-wide">
							{t("discordLogin.classic")}
						</span>
						<span className="block font-text text-xs text-muted-foreground">
							{t("discordLogin.classicHint")}
						</span>
					</span>
					<ChevronDown aria-hidden="true" className="discord-classic-chevron size-4 shrink-0" />
				</button>
			)}

			<Collapsible keepMounted open={methods.classicShown}>
				<div id={classicId} className={featured ? "pt-4" : undefined}>
					{children}
				</div>
			</Collapsible>
		</div>
	);
}
