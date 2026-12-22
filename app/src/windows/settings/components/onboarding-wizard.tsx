import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { Progress } from "@memeover/ui/components/ui/progress";
import { EASE_OUT } from "@memeover/ui/lib/motion";
import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Transition, Variants } from "framer-motion";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { AutoHeight } from "@/components/motion/auto-height";
import { reloadOverlay } from "@/shared/overlay-window";
import { patchSettings } from "@/shared/settings";
import { DEFAULT_SETTINGS } from "@/shared/types";
import { ConnectionCredentialsFields } from "@/windows/settings/components/setup-form/connection-fields";
import memo from "../assets/memo.svg";
import ghost from "../assets/memo-demo-ghost.svg";
import { markOnboardingDone } from "../onboarding-state";
import { usePageWork } from "../settings-close";
import { useConnectionCode } from "./setup-form/connection-code";
import { ConnectionMethods, useConnectionMethods } from "./setup-form/connection-methods";
import type { SetupValues } from "./setup-form/schema";
import { type DiscordConnection, rememberConnectionMethod } from "./setup-form/use-discord-login";

interface OnboardingWizardProps {
	onComplete: () => void;
}

const TOTAL_STEPS = 3;

const normalSlideVariants: Variants = {
	enter: (d: number) => ({ x: d * 40, opacity: 0 }),
	center: { x: 0, opacity: 1 },
	exit: (d: number) => ({ x: d * -40, opacity: 0 }),
};

const reducedSlideVariants: Variants = {
	enter: { opacity: 0 },
	center: { opacity: 1 },
	exit: { opacity: 0 },
};

const reducedFadeTransition: Transition = {
	duration: 0.12,
	ease: EASE_OUT,
};

export function OnboardingWizard({ onComplete }: OnboardingWizardProps) {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const reduceMotion = useReducedMotion() === true;
	const formId = useId();
	const code = useConnectionCode(DEFAULT_SETTINGS.wsUrl);

	const [step, setStep] = useState(0);
	const [direction, setDirection] = useState(1);
	// Fetching a setup code from Discord often means closing this window halfway.
	usePageWork(step > 0);

	function advance() {
		setDirection(1);
		setStep((s) => s + 1);
	}

	function retreat() {
		if (!methods.discord.leavePanel()) return;
		setDirection(-1);
		setStep((s) => s - 1);
	}

	function dismiss() {
		if (!methods.discord.leavePanel()) return;
		markOnboardingDone();
		onComplete();
	}

	const { mutateAsync: saveConnection, isPending } = useMutation({
		mutationFn: async (values: SetupValues | DiscordConnection) => {
			await patchSettings((s) => ({ ...s, ...values }));
		},
		onSuccess: async () => {
			void queryClient.invalidateQueries({ queryKey: ["settings"] });
			await reloadOverlay().catch(() => {}); // The overlay may not be open yet.
			toast.success(t("toast.connectionSaved"));
			advance();
		},
		onError: () => toast.error(t("toast.settingsError")),
	});

	const form = useForm({
		defaultValues: {
			wsUrl: DEFAULT_SETTINGS.wsUrl,
			expertMode: DEFAULT_SETTINGS.expertMode,
			guildId: "",
			token: "",
		} satisfies SetupValues,
		onSubmit: ({ value }) => saveClassic(value),
	});

	// Mounted with the welcome step, so the availability check has answered by the next one.
	const methods = useConnectionMethods({
		official: true,
		initialMethod: "discord",
		offerRetryOnError: true,
		onConnect: saveConnection,
	});

	async function saveClassic(values: SetupValues) {
		if (!methods.discord.leavePanel()) return;
		await saveConnection(values);
		rememberConnectionMethod("classic");
	}

	const stepLabel = t("onboarding.step", { current: step + 1, total: TOTAL_STEPS });
	const progress = ((step + 1) / TOTAL_STEPS) * 100;

	return (
		<div className="memo-onboarding flex flex-col items-center justify-center">
			<div className="w-full max-w-xl space-y-6">
				<div className="space-y-2">
					<div className="flex items-center justify-between text-sm text-muted-foreground">
						<span>{stepLabel}</span>
						{step < TOTAL_STEPS - 1 && (
							<button
								type="button"
								onClick={dismiss}
								disabled={isPending}
								className="font-display text-xs tracking-wide hover:text-foreground transition-colors"
							>
								{t("onboarding.skip")}
							</button>
						)}
					</div>
					<Progress aria-label={stepLabel} value={progress} />
				</div>

				<AutoHeight className="-mx-2 -mt-2 mb-4" contentClassName="p-2">
					<AnimatePresence mode="wait" initial={false} custom={direction}>
						<motion.div
							key={step}
							custom={direction}
							variants={reduceMotion ? reducedSlideVariants : normalSlideVariants}
							initial="enter"
							animate="center"
							exit="exit"
							transition={reduceMotion ? reducedFadeTransition : { duration: 0.22, ease: EASE_OUT }}
						>
							{step === 0 && <StepWelcome />}

							{step === 1 && (
								<NbCard>
									<h2 className="mb-4 font-display text-xl">{t("onboarding.step2_title")}</h2>
									<ConnectionMethods methods={methods} saving={isPending}>
										<form
											id={formId}
											method="post"
											className="space-y-4"
											onSubmit={(event) => {
												event.preventDefault();
												if (!methods.classicShown || isPending || form.state.isSubmitting) return;
												if (form.state.values.expertMode) {
													void form.handleSubmit().catch(() => {});
												} else if (code.values) {
													void saveClassic(code.values).catch(() => {});
												}
											}}
										>
											<ConnectionCredentialsFields
												form={form}
												code={code}
												saving={isPending}
												defaultWsUrl={DEFAULT_SETTINGS.wsUrl}
												inputClassName="border-2 border-foreground/40 focus:border-foreground focus-visible:ring-2"
											/>
										</form>
									</ConnectionMethods>
								</NbCard>
							)}

							{step === 2 && <StepDone />}
						</motion.div>
					</AnimatePresence>
				</AutoHeight>

				<div className="flex gap-3">
					{step === 1 && (
						<NbButton variant="outline" className="flex-1" onClick={retreat} disabled={isPending}>
							{t("onboarding.prev")}
						</NbButton>
					)}

					{step === 0 && (
						<NbButton className="w-full" onClick={advance}>
							{t("onboarding.next")}
						</NbButton>
					)}

					{step === 1 && methods.classicShown && (
						<form.Subscribe
							selector={(s) => [s.isSubmitting, s.canSubmit, s.values.expertMode] as const}
						>
							{([isSubmitting, canSubmit, expertMode]) => (
								<NbButton
									className="flex-1"
									type="submit"
									form={formId}
									disabled={isPending || isSubmitting || (expertMode ? !canSubmit : !code.values)}
								>
									{isPending ? t("connection.saving") : t("onboarding.next")}
								</NbButton>
							)}
						</form.Subscribe>
					)}

					{step === 2 && (
						<NbButton className="w-full" onClick={dismiss}>
							{t("onboarding.finish")}
						</NbButton>
					)}
				</div>
			</div>
		</div>
	);
}

function StepWelcome() {
	const { t } = useTranslation();
	return (
		<NbCard>
			<div className="flex flex-col gap-5 sm:flex-row sm:items-center">
				<img src={memo} alt="" className="size-16 shrink-0 sm:size-24 dark:invert" />
				<div className="space-y-2">
					<h1 className="font-display text-2xl">{t("onboarding.step1_title")}</h1>
					<p className="leading-relaxed">{t("onboarding.step1_desc")}</p>
				</div>
			</div>
		</NbCard>
	);
}

function StepDone() {
	const { t } = useTranslation();
	return (
		<NbCard>
			<div className="flex flex-col gap-4 sm:flex-row sm:items-center">
				<img src={ghost} alt="" className="h-20 w-20 shrink-0 object-cover sm:size-28" />
				<div className="space-y-2">
					<h2 className="font-display text-xl">{t("onboarding.step3_title")}</h2>
					<p className="leading-relaxed">{t("onboarding.step3_desc")}</p>
				</div>
			</div>
		</NbCard>
	);
}
