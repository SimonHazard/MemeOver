import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Badge } from "@memeover/ui/components/ui/badge";
import { Separator } from "@memeover/ui/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@memeover/ui/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@memeover/ui/components/ui/tooltip";
import { NB_TOGGLE_ITEM } from "@memeover/ui/lib/nb-classes";
import { cn } from "@memeover/ui/lib/utils";
import { emit } from "@tauri-apps/api/event";
import { EyeOff, ImageIcon, Play, Square, Type, UserMinus, UserPlus } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Collapsible } from "@/components/motion/collapsible";
import { useAppStore } from "@/shared/store";
import { listenDevEvent } from "./events";
import {
	DEV_OVERLAY_COMMAND,
	DEV_OVERLAY_STATE,
	INITIAL_SIMULATION,
	type OverlaySimulation,
	type SimulationCommand,
} from "./overlay-simulation";

const sampleOptions = [
	{ value: "image", Icon: ImageIcon },
	{ value: "text", Icon: Type },
	{ value: "none", Icon: EyeOff },
] as const;

function StepButton({
	label,
	disabled,
	onClick,
	children,
}: {
	label: string;
	disabled: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<NbButton
						type="button"
						size="icon"
						variant="outline"
						aria-label={label}
						disabled={disabled}
						onClick={onClick}
					/>
				}
			>
				{children}
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

export default function OverlayTestControls() {
	const { t } = useTranslation();
	const alive = useAppStore((s) => s.overlayHealth === "alive");
	const [state, setState] = useState(INITIAL_SIMULATION);
	const [ready, setReady] = useState(false);
	useEffect(
		() =>
			listenDevEvent<OverlaySimulation>(
				DEV_OVERLAY_STATE,
				(snapshot) => {
					setState(snapshot);
					setReady(true);
				},
				() => emit(DEV_OVERLAY_COMMAND, { type: "read" } satisfies SimulationCommand),
			),
		[],
	);
	function send(command: SimulationCommand) {
		void emit(DEV_OVERLAY_COMMAND, command).catch(() => toast.error(t("devOverlay.error")));
	}
	const disabled = !ready || !alive;
	const running = state.enabled && !disabled;
	return (
		<NbCard className="relative @container overflow-hidden">
			{/* Hazard tape: this card only exists in development builds. */}
			<div
				aria-hidden="true"
				className="nb-hazard pointer-events-none absolute inset-x-0 top-0 h-2 border-b border-border"
			/>
			<div className="mt-1 flex flex-wrap items-start justify-between gap-3">
				<div className="min-w-0 space-y-1">
					<div className="flex items-center gap-2">
						<h2 className="font-display text-base tracking-wide">{t("devOverlay.title")}</h2>
						<Badge variant="secondary">DEV</Badge>
					</div>
					<p className="text-sm text-muted-foreground">{t("devOverlay.hintScope")}</p>
				</div>
				<NbButton
					type="button"
					variant={state.enabled ? "outline" : "default"}
					size="sm"
					disabled={disabled}
					onClick={() => send({ type: state.enabled ? "stop" : "start" })}
				>
					{state.enabled ? (
						<Square className="size-3 fill-current" aria-hidden="true" />
					) : (
						<Play className="size-3 fill-current" aria-hidden="true" />
					)}
					{t(state.enabled ? "devOverlay.stop" : "devOverlay.start")}
				</NbButton>
			</div>
			{!alive && (
				<p className="mt-3 flex items-center gap-2 border-2 border-dashed border-foreground/40 px-3 py-2 text-sm">
					<EyeOff className="size-4 shrink-0" aria-hidden="true" />
					{t("devOverlay.showFirst")}
				</p>
			)}
			<Collapsible open={running} keepMounted>
				<Separator className="mt-4" />
				<div className="grid gap-4 pt-4 @min-[21rem]:grid-cols-2 @min-[21rem]:gap-0">
					<section className="space-y-3 @min-[21rem]:pe-4">
						<p
							aria-live="polite"
							className={cn(
								"font-display text-sm tracking-wide tabular-nums transition-colors duration-150 ease-out",
								state.peers === 0 && "text-muted-foreground",
							)}
						>
							{t("devOverlay.peers", { count: state.peers })}
						</p>
						<div className="flex gap-2">
							<StepButton
								label={t("devOverlay.leave")}
								disabled={state.peers === 0}
								onClick={() => send({ type: "leave" })}
							>
								<UserMinus aria-hidden="true" />
							</StepButton>
							<StepButton
								label={t("devOverlay.join")}
								disabled={false}
								onClick={() => send({ type: "join" })}
							>
								<UserPlus aria-hidden="true" />
							</StepButton>
						</div>
						<p className="text-xs leading-relaxed text-muted-foreground">
							{t("devOverlay.hintToasts")}
						</p>
					</section>
					<section className="space-y-3 @min-[21rem]:border-s-2 @min-[21rem]:border-dashed @min-[21rem]:border-foreground/25 @min-[21rem]:ps-4">
						<h3 className="font-display text-sm tracking-wide">{t("devOverlay.media")}</h3>
						<ToggleGroup
							aria-label={t("devOverlay.media")}
							value={[state.media]}
							onValueChange={([media]) => {
								if (media === "image" || media === "text" || media === "none")
									send({ type: "media", media });
							}}
							spacing={2}
						>
							{sampleOptions.map(({ value, Icon }) => {
								const label = t(`devOverlay.${value}`);
								return (
									<Tooltip key={value}>
										<TooltipTrigger
											render={
												<ToggleGroupItem
													value={value}
													aria-label={label}
													className={cn(NB_TOGGLE_ITEM, "size-9 min-w-0 px-0")}
												/>
											}
										>
											<Icon aria-hidden="true" />
										</TooltipTrigger>
										<TooltipContent aria-hidden="true">{label}</TooltipContent>
									</Tooltip>
								);
							})}
						</ToggleGroup>
						<p className="text-xs leading-relaxed text-muted-foreground">
							{t("devOverlay.hintSample")}
						</p>
					</section>
				</div>
			</Collapsible>
		</NbCard>
	);
}
