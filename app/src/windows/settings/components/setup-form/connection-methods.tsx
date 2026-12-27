import { NbTabsFrame, NbTabsList, NbTabsTrigger } from "@memeover/ui/components/branded/nb-tabs";
import { Tabs, TabsContent } from "@memeover/ui/components/ui/tabs";
import { cn } from "@memeover/ui/lib/utils";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import { KeyRound } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { AutoHeight } from "@/components/motion/auto-height";
import { DiscordPanel } from "./discord-panel";
import { DiscordMark } from "./discord-sign-in";
import {
	type DiscordConnection,
	type DiscordLogin,
	discordLoginExpected,
	rememberConnectionMethod,
	useDiscordLogin,
} from "./use-discord-login";

// Matches TabNav so the active pill glides and stays interruptible on rapid switches.
const PILL_SPRING = { type: "spring", duration: 0.34, bounce: 0.14 } as const;

export type ConnectionMethod = "discord" | "code";

export interface ConnectionMethodsState {
	discord: DiscordLogin;
	method: ConnectionMethod;
	/** False while Discord sign-in is not offered: the setup code then stands alone. */
	showTabs: boolean;
	/** True when the classic form is on screen. */
	classicShown: boolean;
	choose: (method: ConnectionMethod) => void;
	resetChoice: () => void;
}

export function useConnectionMethods({
	official,
	initialMethod,
	offerRetryOnError = false,
	onConnect,
}: {
	/** A self-hosted connection reaches the official bot only once the person opens the Discord tab. */
	official: boolean;
	initialMethod: ConnectionMethod;
	/** First-time users can retry a failed availability check without restarting setup. */
	offerRetryOnError?: boolean;
	onConnect: (connection: DiscordConnection) => Promise<void>;
}): ConnectionMethodsState {
	const [chosen, setChosen] = useState<ConnectionMethod | null>(null);
	const [expected] = useState(discordLoginExpected);
	const discord = useDiscordLogin(official || chosen === "discord", async (connection) => {
		await onConnect(connection);
		rememberConnectionMethod("discord");
	});
	const usable =
		discord.login !== null ||
		discord.status === "available" ||
		discord.status === "signed_in" ||
		discord.status === "legacy_session";
	// On first-run outages, offer retry alongside the code until the user picks Discord.
	const retryOffered = offerRetryOnError && discord.status === null && discord.error !== null;
	// Self-hosted connections keep the tab: opening it is how they ask for the official bot.
	const showTabs =
		!official ||
		usable ||
		chosen === "discord" ||
		retryOffered ||
		(discord.status !== "disabled" && expected);
	const method = !showTabs
		? "code"
		: (chosen ??
			(discord.status === "disabled" || (retryOffered && !expected) ? "code" : initialMethod));

	return {
		discord,
		method,
		showTabs,
		classicShown: method === "code",
		resetChoice: () => setChosen(null),
		choose: (next) => {
			if (next === "code" && !discord.leavePanel()) return;
			setChosen(next);
		},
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
	/** The classic form: setup code, or separate fields in expert mode. */
	children: ReactNode;
}) {
	const { t } = useTranslation();
	const tabGroupId = useId();
	const recommendedId = useId();
	const reducedMotion = useReducedMotion() === true;
	const discord = methods.method === "discord";

	return (
		<Tabs
			value={methods.method}
			onValueChange={(value) => {
				if (!saving && (value === "discord" || value === "code")) methods.choose(value);
			}}
			className="memo-connection-methods"
		>
			{methods.showTabs && (
				<LayoutGroup id={tabGroupId}>
					<NbTabsList aria-label={t("connection.methodLabel")}>
						<NbTabsTrigger value="discord" disabled={saving} aria-describedby={recommendedId}>
							{discord && (
								<motion.span
									layoutId="connection-method-pill"
									transition={reducedMotion ? { duration: 0 } : PILL_SPRING}
									className="memo-connection-method-pill absolute inset-0"
									style={{ borderRadius: 8 }}
									aria-hidden="true"
								/>
							)}
							<span className="memo-connection-method-content relative z-10">
								<DiscordMark />
								{t("connection.methodDiscord")}
								{methods.discord.status !== "signed_in" && (
									<span
										id={recommendedId}
										className="memo-connection-recommended"
										aria-hidden="true"
									>
										{t("connection.recommended")}
									</span>
								)}
							</span>
						</NbTabsTrigger>
						<NbTabsTrigger value="code" disabled={saving}>
							{!discord && (
								<motion.span
									layoutId="connection-method-pill"
									transition={reducedMotion ? { duration: 0 } : PILL_SPRING}
									className="memo-connection-method-pill absolute inset-0"
									style={{ borderRadius: 8 }}
									aria-hidden="true"
								/>
							)}
							<span className="memo-connection-method-content relative z-10">
								<KeyRound aria-hidden="true" />
								{t("connection.methodCode")}
							</span>
						</NbTabsTrigger>
					</NbTabsList>
				</LayoutGroup>
			)}
			{/* Without Discord sign-in there is nothing to choose: the setup code sits in the card as
			    is. The tree stays the same either way so a typed code survives the switch. */}
			<NbTabsFrame
				firstTabActive={discord}
				className={cn(
					discord ? "memo-connection-discord bg-secondary-600 text-white" : "bg-background",
					discord && methods.discord.status === "signed_in" && "memo-signed-in",
					// The bare form keeps a little room so input focus rings are not clipped.
					!methods.showTabs && "-m-1 border-0 bg-transparent",
				)}
			>
				{/* Height follows the open method so the card below does not jump. */}
				<AutoHeight contentClassName={methods.showTabs ? "p-4" : "p-1"}>
					<TabsContent value="discord">
						<DiscordPanel discord={methods.discord} savedGuildId={savedGuildId} saving={saving} />
					</TabsContent>
					{/* Kept mounted so a half-typed expert form survives a look at the Discord tab. */}
					<TabsContent
						value="code"
						keepMounted
						onFocusCapture={() => {
							// A late availability check must keep the method already in use.
							if (!methods.showTabs) methods.choose("code");
						}}
					>
						{children}
					</TabsContent>
				</AutoHeight>
			</NbTabsFrame>
		</Tabs>
	);
}
