import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Alert, AlertDescription } from "@memeover/ui/components/ui/alert";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { openUrl } from "@tauri-apps/plugin-opener";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { MessageSquare } from "lucide-react";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AutoHeight } from "@/components/motion/auto-height";
import { Collapsible } from "@/components/motion/collapsible";
import { isTwitchConfigured } from "@/shared/twitch/config";
import { TwitchOptionsPanel } from "./twitch-options";
import { useTwitchConnect } from "./use-twitch-connect";

export function TwitchCard() {
	if (!isTwitchConfigured()) return null;
	return <ConfiguredTwitchCard />;
}

function ConfiguredTwitchCard() {
	const { t } = useTranslation();
	const reduced = useReducedMotion() === true;
	const alphaNoticeId = useId();
	const { account, loading, state, connect, cancel, disconnect, disconnecting } =
		useTwitchConnect();
	const viewKey = account
		? "connected"
		: state.phase === "awaiting_user"
			? "awaiting_user"
			: state.phase;

	return (
		<NbCard>
			<div className="flex flex-col gap-3">
				<div className="min-w-0 flex-1">
					<h2 className="flex items-center gap-2.5 font-display text-base tracking-wide">
						<span className="memo-card-icon" aria-hidden="true">
							<MessageSquare />
						</span>
						{t("stream.twitch.title")}
					</h2>
					<p className="mt-1.5 text-sm font-text text-muted-foreground">
						{t("stream.twitch.desc")}
					</p>
				</div>
				<Alert
					role="note"
					className="block rounded-none border-0 border-l-4 border-secondary bg-secondary-100 dark:bg-secondary-950"
				>
					<AlertDescription id={alphaNoticeId} className="text-foreground">
						<strong className="font-display">{t("stream.twitch.alphaTitle")}</strong>
						<p>{t("stream.twitch.alphaNotice")}</p>
					</AlertDescription>
				</Alert>
				<AutoHeight className="-m-1.5" contentClassName="p-1.5">
					<AnimatePresence mode="popLayout" initial={false}>
						<motion.div
							key={viewKey}
							initial={{ opacity: 0, y: reduced ? 0 : 6 }}
							animate={{
								opacity: 1,
								y: 0,
								transition: { duration: reduced ? DURATION.reduced : 0.18, ease: EASE_OUT },
							}}
							exit={{ opacity: 0, transition: { duration: DURATION.exit, ease: EASE_OUT } }}
						>
							{account ? (
								<div className="flex flex-wrap items-center gap-3">
									<p role="status" className="text-sm font-text">
										{t("stream.twitch.connected", { login: account.login })}
									</p>
									<NbButton
										type="button"
										variant="outline"
										disabled={disconnecting}
										onClick={() => void disconnect()}
									>
										{t("stream.twitch.disconnect")}
									</NbButton>
								</div>
							) : state.phase === "awaiting_user" ? (
								<div className="flex flex-col gap-3">
									<p
										role="status"
										className="border-2 border-foreground p-3 text-center font-mono text-2xl tracking-widest"
									>
										{state.userCode}
									</p>
									<p className="text-sm font-text">{t("stream.twitch.enterCode")}</p>
									<div className="flex flex-wrap gap-3">
										<NbButton
											type="button"
											onClick={() =>
												void openUrl(state.verificationUri).catch(() =>
													toast.error(t("toast.settingsError")),
												)
											}
										>
											{t("stream.twitch.openAgain")}
										</NbButton>
										<NbButton type="button" variant="outline" onClick={cancel}>
											{t("stream.twitch.cancel")}
										</NbButton>
									</div>
								</div>
							) : (
								<div className="flex flex-col items-start gap-3">
									{state.phase === "failed" ? (
										<p role="alert" className="text-sm font-text">
											{t(`stream.twitch.errors.${state.reason}`)}
										</p>
									) : null}
									<NbButton
										type="button"
										aria-describedby={alphaNoticeId}
										disabled={loading || state.phase === "starting"}
										onClick={() => void connect()}
									>
										{state.phase === "starting"
											? t("stream.twitch.starting")
											: state.phase === "failed"
												? t("stream.twitch.retry")
												: t("stream.twitch.connect")}
									</NbButton>
									{state.phase === "starting" ? (
										<NbButton type="button" variant="outline" onClick={cancel}>
											{t("stream.twitch.cancel")}
										</NbButton>
									) : null}
								</div>
							)}
						</motion.div>
					</AnimatePresence>
				</AutoHeight>
				<p className="text-xs font-text text-muted-foreground">{t("stream.twitch.permissions")}</p>
				<Collapsible open={Boolean(account)}>
					{account ? <TwitchOptionsPanel alphaNoticeId={alphaNoticeId} account={account} /> : null}
				</Collapsible>
			</div>
		</NbCard>
	);
}
