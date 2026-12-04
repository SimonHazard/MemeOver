import { Separator } from "@memeover/ui/components/ui/separator";
import { DURATION, EASE_OUT } from "@memeover/ui/lib/motion";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Collapsible } from "@/components/motion/collapsible";
import {
	type SectionName,
	toggleOverlaySection,
	useOpenOverlaySections,
} from "./overlay-sections-state";

const sectionSpring = { type: "spring", duration: 0.3, bounce: 0.23 } as const;
const sectionCollapse = { duration: DURATION.modal, ease: EASE_OUT };

export function OverlaySection({ name, children }: { name: SectionName; children: ReactNode }) {
	const { t } = useTranslation();
	const contentId = useId();
	const open = useOpenOverlaySections((state) => state.open.has(name));
	const [animateSize, setAnimateSize] = useState(true);
	const sizeTransition = open ? sectionSpring : sectionCollapse;

	return (
		<>
			<h2 className="font-display text-base tracking-wide">
				<button
					type="button"
					data-overlay-section={name}
					aria-expanded={open}
					aria-controls={contentId}
					className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-sm text-start hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
					onClick={(event) => {
						setAnimateSize(event.detail > 0 && !event.currentTarget.matches(":focus-visible"));
						toggleOverlaySection(name);
					}}
				>
					{t(`display.group_${name}`)}
					<ChevronDown aria-hidden="true" className="disclosure-chevron size-4 shrink-0" />
				</button>
			</h2>
			<Collapsible
				id={contentId}
				keepMounted
				open={open}
				sizeTransition={animateSize ? sizeTransition : { duration: 0 }}
			>
				<div className="space-y-5 pt-2">
					<div className="space-y-3">
						<p className="text-xs text-muted-foreground">{t(`display.group_${name}_hint`)}</p>
						<Separator />
					</div>
					{children}
				</div>
			</Collapsible>
		</>
	);
}
