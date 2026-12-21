import { ToggleGroup, ToggleGroupItem } from "@memeover/ui/components/ui/toggle-group";
import { cn } from "@memeover/ui/lib/utils";
import { LayoutGroup, motion, useReducedMotion } from "framer-motion";
import {
	ArrowDown,
	ArrowDownLeft,
	ArrowDownRight,
	ArrowLeft,
	ArrowRight,
	ArrowUp,
	ArrowUpLeft,
	ArrowUpRight,
	Crosshair,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { OverlayPosition } from "@/shared/types";

const GRID_SPRING = { type: "spring", duration: 0.24, bounce: 0.12 } as const;

const POSITIONS: Array<{ value: OverlayPosition; icon: ReactNode; labelKey: string; cls: string }> =
	[
		{
			value: "top-left",
			icon: <ArrowUpLeft size={13} strokeWidth={2.5} />,
			labelKey: "display.position_top_left",
			cls: "col-start-1 row-start-1",
		},
		{
			value: "top",
			icon: <ArrowUp size={13} strokeWidth={2.5} />,
			labelKey: "display.position_top",
			cls: "col-start-2 row-start-1",
		},
		{
			value: "top-right",
			icon: <ArrowUpRight size={13} strokeWidth={2.5} />,
			labelKey: "display.position_top_right",
			cls: "col-start-3 row-start-1",
		},
		{
			value: "left",
			icon: <ArrowLeft size={13} strokeWidth={2.5} />,
			labelKey: "display.position_left",
			cls: "col-start-1 row-start-2",
		},
		{
			value: "center",
			icon: <Crosshair size={13} strokeWidth={2.5} />,
			labelKey: "display.position_center",
			cls: "col-start-2 row-start-2",
		},
		{
			value: "right",
			icon: <ArrowRight size={13} strokeWidth={2.5} />,
			labelKey: "display.position_right",
			cls: "col-start-3 row-start-2",
		},
		{
			value: "bottom-left",
			icon: <ArrowDownLeft size={13} strokeWidth={2.5} />,
			labelKey: "display.position_bottom_left",
			cls: "col-start-1 row-start-3",
		},
		{
			value: "bottom",
			icon: <ArrowDown size={13} strokeWidth={2.5} />,
			labelKey: "display.position_bottom",
			cls: "col-start-2 row-start-3",
		},
		{
			value: "bottom-right",
			icon: <ArrowDownRight size={13} strokeWidth={2.5} />,
			labelKey: "display.position_bottom_right",
			cls: "col-start-3 row-start-3",
		},
	];

/** Translation key per position, shared with the preview summary. */
export const POSITION_LABEL_KEYS = Object.fromEntries(
	POSITIONS.map((pos) => [pos.value, pos.labelKey]),
) as Record<OverlayPosition, string>;

const ITEM_BASE = [
	"group/pos relative flex h-8 w-full items-center justify-center p-0",
	"rounded-sm! border border-border bg-accent/50 text-muted-foreground",
	"transition-[background-color,border-color,color] duration-150 ease-out",
	"hover:border-foreground hover:text-foreground",
	"data-pressed:border-foreground data-pressed:text-primary-foreground",
	"data-pressed:ring-1 data-pressed:ring-foreground",
	"focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
].join(" ");

interface PositionGridProps {
	value: OverlayPosition;
	onChange: (v: OverlayPosition) => void;
}

export function PositionGrid({ value, onChange }: PositionGridProps) {
	const { t } = useTranslation();
	const reduced = useReducedMotion() === true;

	return (
		<LayoutGroup id="position-grid">
			<ToggleGroup
				value={[value]}
				onValueChange={([next]) => {
					if (next) onChange(next);
				}}
				className="memo-position-grid grid w-full grid-cols-3 grid-rows-3 gap-1"
			>
				{POSITIONS.map((pos) => {
					const selected = pos.value === value;
					return (
						<ToggleGroupItem
							key={pos.value}
							value={pos.value}
							aria-label={t(pos.labelKey)}
							title={t(pos.labelKey)}
							className={cn(pos.cls, ITEM_BASE)}
						>
							{selected && (
								<motion.span
									layoutId="position-grid-active"
									transition={reduced ? { duration: 0 } : GRID_SPRING}
									className="pointer-events-none absolute inset-0 bg-primary"
									style={{ borderRadius: 3 }}
									aria-hidden="true"
								/>
							)}
							<span className="relative z-10 transition-transform duration-150 ease-out group-active/pos:scale-90 motion-reduce:group-active/pos:scale-100">
								{pos.icon}
							</span>
						</ToggleGroupItem>
					);
				})}
			</ToggleGroup>
		</LayoutGroup>
	);
}
