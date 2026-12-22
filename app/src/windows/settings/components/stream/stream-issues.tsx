import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Separator } from "@memeover/ui/components/ui/separator";
import { CornerDownRight, Lightbulb, Radio } from "lucide-react";
import { useTranslation } from "react-i18next";

const ISSUES = ["video", "fullscreen", "mixed", "isolate"] as const;

// ─── Component ────────────────────────────────────────────────────────────────

export function StreamIssues() {
	const { t } = useTranslation();

	return (
		<NbCard className="memo-stream-help">
			<div className="space-y-4">
				<div>
					<h2 className="flex items-center gap-2.5 font-display text-base tracking-wide">
						<span className="memo-card-icon" aria-hidden="true">
							<Radio />
						</span>
						{t("stream.issues.title")}
					</h2>
					<p className="mt-1.5 max-w-[65ch] text-sm font-text text-muted-foreground">
						{t("stream.issues.desc")}
					</p>
				</div>

				<Separator />

				<div className="divide-y divide-border">
					{ISSUES.map((issue) => (
						<section key={issue} className="space-y-2 py-3.5 first:pt-0 last:pb-0">
							<h3 className="font-display text-sm tracking-wide text-foreground">
								{t(`stream.issues.${issue}Title`)}
							</h3>
							<p className="max-w-[65ch] text-sm font-text leading-relaxed text-muted-foreground">
								{t(`stream.issues.${issue}Problem`)}
							</p>
							<p className="flex max-w-[65ch] items-start gap-2 border-l-2 border-primary/80 pl-3 text-sm font-text font-medium leading-relaxed text-foreground">
								<CornerDownRight
									className="mt-1 size-3.5 shrink-0 text-primary-700 dark:text-primary-400"
									aria-hidden="true"
								/>
								<span>{t(`stream.issues.${issue}Hint`)}</span>
							</p>
						</section>
					))}
				</div>

				<Separator />

				<p className="flex items-start gap-2 text-sm font-text text-muted-foreground">
					<Lightbulb className="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden="true" />
					<span>{t("stream.issues.testTip")}</span>
				</p>
			</div>
		</NbCard>
	);
}
