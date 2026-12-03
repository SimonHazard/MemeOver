import { Separator } from "@memeover/ui/components/ui/separator";
import { ChevronDown } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useTranslation } from "react-i18next";
import {
	type SectionName,
	toggleOverlaySection,
	useOpenOverlaySections,
} from "./overlay-sections-state";

export function OverlaySection({ name, children }: { name: SectionName; children: ReactNode }) {
	const { t } = useTranslation();
	const contentId = useId();
	const open = useOpenOverlaySections((state) => state.open.has(name));

	return (
		<>
			<h2 className="font-display text-base tracking-wide">
				<button
					type="button"
					data-overlay-section={name}
					aria-expanded={open}
					aria-controls={contentId}
					className="flex w-full cursor-pointer items-start justify-between gap-3 rounded-sm text-start hover:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
					onClick={() => toggleOverlaySection(name)}
				>
					{t(`display.group_${name}`)}
					<ChevronDown aria-hidden="true" className="disclosure-chevron size-4 shrink-0" />
				</button>
			</h2>
			<div id={contentId} className="memo-overlay-section-content" inert={!open}>
				<div className="min-h-0">
					<div className="space-y-5 pt-2">
						<div className="space-y-3">
							<p className="text-xs text-muted-foreground">{t(`display.group_${name}_hint`)}</p>
							<Separator />
						</div>
						{children}
					</div>
				</div>
			</div>
		</>
	);
}
