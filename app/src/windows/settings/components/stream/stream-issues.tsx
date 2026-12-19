import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Separator } from "@memeover/ui/components/ui/separator";
import { useTranslation } from "react-i18next";

const ISSUES = ["video", "fullscreen", "mixed", "isolate"] as const;

// ─── Component ────────────────────────────────────────────────────────────────

export function StreamIssues() {
	const { t } = useTranslation();

	return (
		<NbCard className="memo-stream-help">
			<div className="space-y-4">
				<div>
					<h2 className="font-display text-base tracking-wide">{t("stream.issues.title")}</h2>
					<p className="text-sm font-text text-muted-foreground mt-1">{t("stream.issues.desc")}</p>
				</div>

				<Separator />

				{ISSUES.map((issue) => (
					<section key={issue} className="space-y-1.5">
						<h3 className="font-display text-sm tracking-wide">
							{t(`stream.issues.${issue}Title`)}
						</h3>
						<p className="text-sm font-text text-muted-foreground">
							{t(`stream.issues.${issue}Problem`)}
						</p>
						<p className="text-sm font-text">{t(`stream.issues.${issue}Hint`)}</p>
					</section>
				))}

				<Separator />

				<p className="text-sm font-text">{t("stream.issues.testTip")}</p>
			</div>
		</NbCard>
	);
}
