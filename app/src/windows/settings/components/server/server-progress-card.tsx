import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Progress } from "@memeover/ui/components/ui/progress";
import { cn } from "@memeover/ui/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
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
	const reduced = useReducedMotion() === true;
	const current = steps.findIndex((step) => step.state === "active");

	return (
		<NbCard>
			<div className="flex flex-col gap-3">
				<h2 className="font-display text-sm tracking-wide">{title}</h2>
				<Progress value={progress} aria-label={title} />
				<ol className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-1">
					{steps.map(({ title: label, state }, index) => (
						<li
							key={label}
							aria-current={index === current ? "step" : undefined}
							className={cn(
								"-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-[color,background-color] duration-150 ease-out",
								state === "idle" && "text-muted-foreground",
								state === "done" && "text-foreground/85",
								state === "active" && "bg-primary/15 font-semibold text-foreground",
							)}
						>
							<span className="relative grid size-5 shrink-0 place-items-center">
								<AnimatePresence mode="popLayout" initial={false}>
									{state === "done" ? (
										<motion.span
											key="done"
											initial={{ opacity: 0, scale: reduced ? 1 : 0.75 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: reduced ? 1 : 0.75 }}
											transition={
												reduced
													? { duration: 0.12 }
													: { type: "spring", duration: 0.22, bounce: 0.15 }
											}
											className="inline-flex text-success"
										>
											<CheckCircle2 className="size-5 shrink-0" aria-label={doneLabel} role="img" />
										</motion.span>
									) : (
										<motion.span
											key={state}
											initial={{ opacity: 0, scale: reduced ? 1 : 0.85 }}
											animate={{ opacity: 1, scale: 1 }}
											exit={{ opacity: 0, scale: reduced ? 1 : 0.85 }}
											transition={{ duration: reduced ? 0.12 : 0.15 }}
											className={cn(
												"grid size-5 shrink-0 place-items-center rounded-md font-display text-xs tabular-nums transition-[color,background-color,border-color] duration-150 ease-out",
												state === "active"
													? "bg-primary text-primary-foreground"
													: "border border-border bg-muted/60 text-muted-foreground",
											)}
										>
											{index + 1}
										</motion.span>
									)}
								</AnimatePresence>
							</span>
							<span className="min-w-0">{label}</span>
						</li>
					))}
				</ol>
			</div>
		</NbCard>
	);
}
