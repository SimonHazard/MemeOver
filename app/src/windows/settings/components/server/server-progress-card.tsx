import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Progress } from "@memeover/ui/components/ui/progress";
import { cn } from "@memeover/ui/lib/utils";
import { CheckCircle2 } from "lucide-react";
import type { ServerStep } from "./types";

export function ServerProgressCard({
	title,
	steps,
	doneLabel,
	progress,
}: {
	title: string;
	steps: ServerStep[];
	doneLabel: string;
	progress: number;
}) {
	return (
		<NbCard>
			<div className="flex flex-col gap-3">
				<h2 className="font-display text-sm tracking-wide">{title}</h2>
				<Progress value={progress} aria-label={title} />
				<ol className="grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-1">
					{steps.map(({ title: label, state }, index) => (
						<li
							key={label}
							className={cn(
								"flex items-center gap-2 text-sm",
								state === "idle" && "text-muted-foreground",
								state === "active" && "font-semibold",
							)}
						>
							{state === "done" ? (
								<CheckCircle2 className="size-5 shrink-0" aria-label={doneLabel} role="img" />
							) : (
								<span
									className={cn(
										"grid size-5 shrink-0 place-items-center rounded font-display text-xs",
										state === "active" && "bg-primary text-primary-foreground",
									)}
								>
									{index + 1}
								</span>
							)}
							{label}
						</li>
					))}
				</ol>
			</div>
		</NbCard>
	);
}
