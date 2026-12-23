import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { lazy, Suspense, useId } from "react";
import { useTranslation } from "react-i18next";
import { Collapsible } from "@/components/motion/collapsible";
import { desktopPlaybackEnabled } from "@/shared/stream-destination";
import type { Settings } from "@/shared/types";
import { ScreenTestButton, useScreenTestToggle } from "./components/screen-test-button";
import { FullscreenCompatibilityNotice } from "./fullscreen-compatibility-notice";
import { AnimationSection } from "./sections/animation-section";
import { AppearanceSection } from "./sections/appearance-section";
import { AuthorSection } from "./sections/author-section";
import { FormActions } from "./sections/form-actions";
import { MediaTypesSection } from "./sections/media-types-section";
import { NotificationsSection } from "./sections/notifications-section";
import { OverlayToolbar } from "./sections/overlay-toolbar";
import { PlacementSection } from "./sections/placement-section";
import { ProfilesSection } from "./sections/profiles-section";
import { ReactionsSection } from "./sections/reactions-section";
import { StickyPreview } from "./sections/sticky-preview";
import { TextSection } from "./sections/text-section";
import { TimingSoundSection } from "./sections/timing-sound-section";
import { UnsavedChangesDialog } from "./unsaved-changes-dialog";
import { useOverlayForm } from "./use-overlay-form";
import { usePreviewHero } from "./use-preview-hero";

export interface OverlayFormProps {
	initialData: Settings;
}

const OverlayTestControls = import.meta.env.DEV
	? lazy(() => import("@/dev/overlay-test-controls"))
	: null;

export function OverlayForm({ initialData }: OverlayFormProps) {
	const { t } = useTranslation();
	const { form, acceptSurprise, declineSurprise, isPending, saveAndApplyValues } =
		useOverlayForm(initialData);
	const formId = useId();
	const { grid, hero, toggle } = usePreviewHero();
	const desktopEnabled = desktopPlaybackEnabled(initialData);
	const test = useScreenTestToggle(desktopEnabled);

	return (
		<div className="memo-page memo-display">
			<div className="mx-auto max-w-6xl">
				<form.AppForm>
					<OverlayToolbar desktopEnabled={desktopEnabled}>
						<ProfilesSection onApplyProfile={saveAndApplyValues} />
						<ScreenTestButton test={test} />
						<FormActions isPending={isPending} formId={formId} />
					</OverlayToolbar>
					{initialData.offerSurpriseOverlay && (
						<form.Subscribe selector={(s) => s.isDefaultValue && s.values.authorStyle === "badge"}>
							{(open) => (
								<Collapsible open={open}>
									<NbCard className="mb-4 flex flex-row flex-wrap items-center gap-3 p-4">
										<div className="flex-1 min-w-56">
											<h2 className="font-display text-sm">{t("display.surprise_title")}</h2>
											<p className="text-sm">
												{t("display.surprise_hint")} {t("display.surprise_backup")}
											</p>
										</div>
										<NbButton type="button" size="sm" disabled={isPending} onClick={acceptSurprise}>
											{t("display.surprise_try")}
										</NbButton>
										<NbButton
											type="button"
											size="sm"
											variant="outline"
											disabled={isPending}
											onClick={() => declineSurprise()}
										>
											{t("display.surprise_keep")}
										</NbButton>
									</NbCard>
								</Collapsible>
							)}
						</form.Subscribe>
					)}
					<FullscreenCompatibilityNotice />
					<div className="memo-display-grid" ref={grid} data-hero={hero || undefined}>
						<aside className="memo-preview-column">
							<StickyPreview hero={hero} onToggleHero={toggle} test={test} />
						</aside>
						<div className="memo-display-fields min-w-0 space-y-2">
							<form
								id={formId}
								className="memo-display-fields space-y-2"
								onSubmit={(event) => {
									event.preventDefault();
									// Persistence failures are reported by the mutation toast.
									void form.handleSubmit().catch(() => {});
								}}
							>
								<UnsavedChangesDialog isPending={isPending} />
								<NbCard>
									<PlacementSection />
								</NbCard>

								<NbCard>
									<AuthorSection />
								</NbCard>

								<NbCard>
									<AnimationSection />
								</NbCard>

								<NbCard>
									<TextSection />
								</NbCard>

								<NbCard>
									<AppearanceSection />
								</NbCard>

								<NbCard>
									<MediaTypesSection />
								</NbCard>

								<NbCard>
									<TimingSoundSection />
								</NbCard>

								<NbCard>
									<ReactionsSection />
								</NbCard>

								<NbCard>
									<NotificationsSection />
								</NbCard>
							</form>
							{OverlayTestControls && (
								<Suspense fallback={null}>
									<OverlayTestControls />
								</Suspense>
							)}
						</div>
					</div>
				</form.AppForm>
			</div>
		</div>
	);
}
