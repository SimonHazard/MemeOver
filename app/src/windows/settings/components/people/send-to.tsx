import type { Person } from "@memeover/shared";
import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Button } from "@memeover/ui/components/ui/button";
import { invoke } from "@tauri-apps/api/core";
import {
	Popover,
	PopoverClose,
	PopoverContent,
	PopoverDescription,
	PopoverTitle,
	PopoverTrigger,
} from "@ui-sdk/react/popover";
import { Check, Send, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { HistoryItem } from "@/shared/history";
import { compareNames, type PeopleState, recipientsOf, toDirectMeme } from "@/shared/people";
import { PersonAvatar } from "../person-avatar";
import { DiscordMark } from "../setup-form/discord-sign-in";

const errorKeys = new Map<unknown, `sendTo.${string}`>([
	["recipient_offline", "sendTo.errorOffline"],
	["media_unavailable", "sendTo.errorMedia"],
	["paused", "sendTo.errorPaused"],
	["rate_limited", "sendTo.errorBusy"],
	["session_expired", "sendTo.errorSession"],
	["not_member", "sendTo.errorNotMember"],
]);

interface SendToProps {
	item: HistoryItem;
	/** The server connected now, which an older item may not come from. */
	guildId: string;
	people: PeopleState;
	disabled: boolean;
	onSignIn: () => void;
}

/** Plays a history item on one person's overlay. Stays open so several people can be picked. */
export function SendTo({ item, guildId, people, disabled, onSignIn }: SendToProps) {
	const { t } = useTranslation();
	const [open, setOpen] = useState(false);
	const [opening, setOpening] = useState(0);
	const signedOut = people.status === "signed_out";

	return (
		<Popover
			open={open && !disabled}
			onOpenChange={(next) => {
				setOpen(next);
				if (next) setOpening((count) => count + 1);
			}}
		>
			<PopoverTrigger
				disabled={disabled}
				render={
					<NbButton
						type="button"
						variant="outline"
						className="font-text font-semibold tracking-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
					/>
				}
			>
				<Send className="size-4" aria-hidden="true" />
				{t("sendTo.button")}
			</PopoverTrigger>
			<PopoverContent
				side="top"
				align="center"
				sideOffset={10}
				className="z-50 max-h-(--available-height) w-76 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain origin-(--transform-origin) rounded-xl border-2 border-foreground bg-popover p-3 text-popover-foreground shadow-[4px_5px_0_var(--nb-shadow)] transition-[opacity,transform] duration-150 ease-out data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:scale-95 data-ending-style:opacity-0 motion-reduce:transition-none"
			>
				<div className="mb-2 flex items-start justify-between gap-2">
					<div className="min-w-0">
						<PopoverTitle className="font-display text-sm tracking-wide">
							{t("sendTo.title")}
						</PopoverTitle>
						<PopoverDescription className="mt-0.5 text-xs text-pretty text-muted-foreground">
							{t(signedOut ? "sendTo.signIn" : "sendTo.hint")}
						</PopoverDescription>
					</div>
					<PopoverClose
						aria-label={t("connection.close")}
						render={<Button variant="ghost" size="icon-xs" />}
					>
						<X className="size-3.5" aria-hidden="true" />
					</PopoverClose>
				</div>
				{signedOut ? (
					<PopoverClose render={<NbButton type="button" className="w-full" />} onClick={onSignIn}>
						<DiscordMark className="size-4" />
						{t("discordLogin.continue")}
					</PopoverClose>
				) : people.status === "ready" ? (
					// Reopened while it still fades out, the popover would keep the previous results.
					<Recipients key={opening} item={item} guildId={guildId} people={people} />
				) : (
					<p role="status" className="text-sm text-pretty">
						{t(
							people.status === "loading"
								? "people.loading"
								: people.status === "not_member"
									? "people.notMember"
									: "people.unavailable",
						)}
					</p>
				)}
			</PopoverContent>
		</Popover>
	);
}

function Recipients({
	item,
	guildId,
	people,
}: {
	item: HistoryItem;
	guildId: string;
	people: Extract<PeopleState, { status: "ready" }>;
}) {
	const { t } = useTranslation();
	const [progress, setProgress] = useState<Record<string, "sending" | "sent">>({});
	const [result, setResult] = useState<{ failed: boolean; message: string } | null>(null);
	const recipients = recipientsOf(people).sort(compareNames);

	async function send(person: Person) {
		if (progress[person.id]) return;
		const { name } = person;
		setResult(null);
		setProgress((current) => ({ ...current, [person.id]: "sending" }));
		try {
			await invoke("discord_login_send", {
				guildId,
				meme: toDirectMeme(item, person.id),
			});
			setProgress((current) => ({ ...current, [person.id]: "sent" }));
			setResult({ failed: false, message: t("sendTo.sentTo", { name }) });
		} catch (problem) {
			setProgress(({ [person.id]: _failed, ...others }) => others);
			setResult({
				failed: true,
				message: t(errorKeys.get(problem) ?? "sendTo.errorFailed", { name }),
			});
		}
	}

	return (
		<>
			{recipients.length > 0 ? (
				<ul
					aria-label={t("people.title")}
					className="-mx-1 max-h-56 overflow-y-auto overscroll-contain px-1"
				>
					{recipients.map((person) => {
						const step = progress[person.id];
						return (
							<li key={person.id}>
								<button
									type="button"
									className="memo-recipient"
									aria-disabled={step !== undefined || undefined}
									onClick={() => void send(person)}
								>
									<PersonAvatar name={person.name} url={person.avatar_url} className="size-8" />
									<span dir="auto" className="min-w-0 flex-1 truncate text-sm font-semibold">
										{person.name}
									</span>
									<span className="memo-recipient-step" data-step={step}>
										{step === "sent" ? (
											<Check className="size-3.5" strokeWidth={3} aria-hidden="true" />
										) : (
											<Send className="size-3.5" aria-hidden="true" />
										)}
										{t(
											step === "sent"
												? "sendTo.sent"
												: step === "sending"
													? "sendTo.sending"
													: "sendTo.send",
										)}
									</span>
								</button>
							</li>
						);
					})}
				</ul>
			) : (
				<p className="text-sm text-pretty">{t("people.alone")}</p>
			)}
			{people.guests > 0 && (
				<p className="mt-2 text-xs text-pretty text-muted-foreground">
					{t("sendTo.guests", { count: people.guests })}
				</p>
			)}
			<p role="status" className="sr-only">
				{result && !result.failed && result.message}
			</p>
			{result?.failed && (
				<p role="alert" className="mt-2 text-sm font-semibold text-pretty text-destructive">
					{result.message}
				</p>
			)}
		</>
	);
}
