import { ToggleGroup, ToggleGroupItem } from "@memeover/ui/components/ui/toggle-group";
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

/** Row by row: the order places each button in the grid. */
const POSITIONS: Array<{ value: OverlayPosition; icon: ReactNode; labelKey: string }> = [
	{
		value: "top-left",
		icon: <ArrowUpLeft size={13} strokeWidth={2.5} />,
		labelKey: "display.position_top_left",
	},
	{
		value: "top",
		icon: <ArrowUp size={13} strokeWidth={2.5} />,
		labelKey: "display.position_top",
	},
	{
		value: "top-right",
		icon: <ArrowUpRight size={13} strokeWidth={2.5} />,
		labelKey: "display.position_top_right",
	},
	{
		value: "left",
		icon: <ArrowLeft size={13} strokeWidth={2.5} />,
		labelKey: "display.position_left",
	},
	{
		value: "center",
		icon: <Crosshair size={13} strokeWidth={2.5} />,
		labelKey: "display.position_center",
	},
	{
		value: "right",
		icon: <ArrowRight size={13} strokeWidth={2.5} />,
		labelKey: "display.position_right",
	},
	{
		value: "bottom-left",
		icon: <ArrowDownLeft size={13} strokeWidth={2.5} />,
		labelKey: "display.position_bottom_left",
	},
	{
		value: "bottom",
		icon: <ArrowDown size={13} strokeWidth={2.5} />,
		labelKey: "display.position_bottom",
	},
	{
		value: "bottom-right",
		icon: <ArrowDownRight size={13} strokeWidth={2.5} />,
		labelKey: "display.position_bottom_right",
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
							className={ITEM_BASE}
						>
							{selected && (
								<motion.span
									layoutId="position-grid-active"
									transition={reduced ? { duration: 0 } : GRID_SPRING}
									className="pointer-events-none absolute inset-0 rounded-[inherit] bg-primary"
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
