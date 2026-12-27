import { PEOPLE_LIMIT, type Person } from "@memeover/shared";
import { NbBadge } from "@memeover/ui/components/branded/nb-badge";
import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { Button } from "@memeover/ui/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@memeover/ui/components/ui/tooltip";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Eye, EyeOff } from "lucide-react";
import { type ReactNode, useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AutoHeight } from "@/components/motion/auto-height";
import { mutedIdSet } from "@/shared/muted-authors";
import { compareNames, type PeopleState } from "@/shared/people";
import type { MutedAuthor } from "@/shared/types";
import { PersonAvatar } from "../person-avatar";
import { DiscordMark, DiscordWaiting, discordErrorKey } from "../setup-form/discord-sign-in";
import type { DiscordLogin } from "../setup-form/use-discord-login";
import { useMutePerson } from "./use-mute-person";

/** Who else is connected to the server, or what signing in with Discord would add. */
export function PeoplePanel({
	people,
	discord,
	mutedAuthors,
}: {
	people: PeopleState;
	discord: DiscordLogin;
	mutedAuthors: MutedAuthor[];
}) {
	const reduced = useReducedMotion() === true;
	// The overlay hears about a new session a moment after this window. A session that ended
	// elsewhere leaves this window behind instead, until it asks again.
	const outOfStep = people.status === "signed_out" && discord.status === "signed_in";
	const { loadStatus } = discord;
	useEffect(() => {
		if (outOfStep) void loadStatus();
	}, [loadStatus, outOfStep]);
	const view = outOfStep ? "loading" : people.status;

	return (
		<AutoHeight
			className="memo-club-people"
			contentClassName={view === "signed_out" ? "memo-people-pitch" : "memo-people-list"}
		>
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.div
					key={view}
					initial={{ opacity: 0 }}
					animate={{
						opacity: 1,
						transition: { duration: reduced ? DURATION.reduced : 0.2, ease: EASE_OUT },
					}}
					exit={{ opacity: 0, transition: { duration: DURATION.exit, ease: EASE_OUT } }}
				>
					{people.status === "ready" ? (
						<PeopleList {...people} mutedAuthors={mutedAuthors} />
					) : view === "signed_out" ? (
						<Pitch discord={discord} />
					) : (
						<Waiting status={people.status === "signed_out" ? "loading" : people.status} />
					)}
				</motion.div>
			</AnimatePresence>
		</AutoHeight>
	);
}

function Title({ children }: { children?: ReactNode }) {
	const { t } = useTranslation();
	return (
		<div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
			<h3 className="font-display text-sm tracking-wide">{t("people.title")}</h3>
			{children}
		</div>
	);
}

function Pitch({ discord }: { discord: DiscordLogin }) {
	const { t } = useTranslation();
	if (discord.login) return <DiscordWaiting discord={discord} />;
	return (
		<div className="flex flex-wrap items-center gap-x-6 gap-y-3">
			<div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
				<DiscordMark className="mt-0.5 size-6 shrink-0" />
				<div className="min-w-0 space-y-1">
					<h3 className="font-display text-sm leading-snug tracking-wide">
						{t("discordLogin.title")}
					</h3>
					<p className="text-sm text-pretty">{t("people.pitch")}</p>
					<p className="text-xs text-pretty text-white/85">{t("discordLogin.visible")}</p>
					{discord.error && (
						<p role="alert" className="text-sm font-semibold text-pretty text-primary-200">
							{t(discordErrorKey(discord.error))}
						</p>
					)}
				</div>
			</div>
			<NbButton type="button" onClick={() => void discord.start()}>
				{t("discordLogin.continue")}
			</NbButton>
		</div>
	);
}

function Waiting({ status }: { status: Exclude<PeopleState["status"], "ready" | "signed_out"> }) {
	const { t } = useTranslation();
	return (
		<div className="space-y-2" role="status">
			<Title />
			{status === "loading" ? (
				<>
					<span className="sr-only">{t("people.loading")}</span>
					<div className="memo-people-grid" aria-hidden="true">
						{["w-28", "w-36"].map((width) => (
							<div key={width} className="memo-person">
								<span className="size-9 rounded-full bg-muted motion-safe:animate-pulse" />
								<span className={`h-4 rounded-sm bg-muted motion-safe:animate-pulse ${width}`} />
							</div>
						))}
					</div>
				</>
			) : (
				<p className="text-sm text-pretty text-muted-foreground">
					{t(status === "not_member" ? "people.notMember" : "people.unavailable")}
				</p>
			)}
		</div>
	);
}

function PeopleList({
	selfId,
	people,
	guests,
	mutedAuthors,
}: Extract<PeopleState, { status: "ready" }> & { mutedAuthors: MutedAuthor[] }) {
	const { t } = useTranslation();
	const { mute, unmute } = useMutePerson();
	const muted = useMemo(() => mutedIdSet(mutedAuthors), [mutedAuthors]);
	const sorted = useMemo(
		() =>
			[...people].sort(
				(a, b) => Number(b.id === selfId) - Number(a.id === selfId) || compareNames(a, b),
			),
		[people, selfId],
	);
	const alone = people.every((person) => person.id === selfId);

	return (
		<div className="space-y-2">
			<Title>
				{guests > 0 && (
					<p className="text-xs text-muted-foreground tabular-nums">
						{t("people.guests", { count: guests })}
					</p>
				)}
			</Title>
			<ul className="memo-people-grid" aria-label={t("people.title")}>
				{sorted.map((person) => (
					<PersonRow
						key={person.id}
						person={person}
						self={person.id === selfId}
						muted={muted.has(person.id)}
						onMute={() =>
							mute({ id: person.id, username: person.name, avatarUrl: person.avatar_url })
						}
						onUnmute={() => unmute(person.id)}
					/>
				))}
			</ul>
			{(alone || people.length >= PEOPLE_LIMIT) && (
				<p className="text-xs text-pretty text-muted-foreground">
					{alone ? t("people.alone") : t("people.capped", { count: PEOPLE_LIMIT })}
				</p>
			)}
		</div>
	);
}

function PersonRow({
	person,
	self,
	muted,
	onMute,
	onUnmute,
}: {
	person: Person;
	self: boolean;
	muted: boolean;
	onMute: () => void;
	onUnmute: () => void;
}) {
	const { t } = useTranslation();
	const Icon = muted ? Eye : EyeOff;
	return (
		<li className="memo-person" data-muted={muted || undefined}>
			<PersonAvatar name={person.name} url={person.avatar_url} />
			<div className="min-w-0 flex-1">
				{/* A whole list of names scrolling at once would be hard to read. */}
				<p dir="auto" title={person.name} className="truncate text-sm leading-tight font-semibold">
					{person.name}
				</p>
				{muted && <p className="text-xs text-muted-foreground">{t("people.muted")}</p>}
			</div>
			{self ? (
				<NbBadge variant="outline" className="px-1.5 py-0 text-[0.65rem]">
					{t("people.you")}
				</NbBadge>
			) : (
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								type="button"
								variant="ghost"
								size="sm"
								className="-me-2 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
								aria-label={t(muted ? "people.unmuteNamed" : "people.muteNamed", {
									name: person.name,
								})}
								onClick={muted ? onUnmute : onMute}
							/>
						}
					>
						<Icon className="size-4 shrink-0" aria-hidden="true" />
						{t(muted ? "people.unmute" : "people.mute")}
					</TooltipTrigger>
					<TooltipContent className="max-w-64 text-pretty">
						{t(muted ? "people.unmuteHint" : "people.muteHint")}
					</TooltipContent>
				</Tooltip>
			)}
		</li>
	);
}
