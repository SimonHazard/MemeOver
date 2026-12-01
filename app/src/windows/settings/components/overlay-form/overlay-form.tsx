import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { lazy, Suspense, useId } from "react";
import { useTranslation } from "react-i18next";
import type { Settings } from "@/shared/types";
import { FullscreenCompatibilityNotice } from "./fullscreen-compatibility-notice";
import { AppearanceSection } from "./sections/appearance-section";
import { FormActions } from "./sections/form-actions";
import { MediaTypesSection } from "./sections/media-types-section";
import { NotificationsSection } from "./sections/notifications-section";
import { OverlayControls } from "./sections/overlay-controls";
import { PlacementSection } from "./sections/placement-section";
import { ProfilesSection } from "./sections/profiles-section";
import { ReactionsSection } from "./sections/reactions-section";
import { StickyPreview } from "./sections/sticky-preview";
import { TextSection } from "./sections/text-section";
import { TimingSoundSection } from "./sections/timing-sound-section";
import { UnsavedChangesDialog } from "./unsaved-changes-dialog";
import { useOverlayForm } from "./use-overlay-form";

export interface OverlayFormProps {
	initialData: Settings;
}

const OverlayTestControls = import.meta.env.DEV
	? lazy(() => import("@/dev/overlay-test-controls"))
	: null;

export function OverlayForm({ initialData }: OverlayFormProps) {
	const { form, isPending, saveAndApplyValues } = useOverlayForm(initialData);
	const { t } = useTranslation();
	const formId = useId();

	return (
		<div className="memo-page memo-display">
			<div className="mx-auto max-w-6xl space-y-5">
				<header className="memo-page-heading">
					<h1>{t("tabs.overlay")}</h1>
				</header>
				<form.AppForm>
					<div className="memo-display-grid">
						<aside className="memo-preview-column">
							<StickyPreview />
							<div className="memo-save-wide">
								<FormActions isPending={isPending} formId={formId} />
							</div>
						</aside>
						<div className="memo-display-fields space-y-5 min-w-0">
							<FullscreenCompatibilityNotice />
							<NbCard>
								<OverlayControls />
							</NbCard>
							{OverlayTestControls && (
								<Suspense fallback={null}>
									<OverlayTestControls />
								</Suspense>
							)}
							<form
								id={formId}
								className="memo-display-fields space-y-5"
								onSubmit={(event) => {
									event.preventDefault();
									// Persistence failures are reported by the mutation toast.
									void form.handleSubmit().catch(() => {});
								}}
							>
								<UnsavedChangesDialog isPending={isPending} />
								<NbCard>
									<ProfilesSection onApplyProfile={saveAndApplyValues} />
								</NbCard>

								<NbCard>
									<PlacementSection />
								</NbCard>

								<NbCard>
									<TimingSoundSection />
								</NbCard>

								<NbCard>
									<NotificationsSection />
								</NbCard>

								<NbCard>
									<ReactionsSection />
								</NbCard>

								<NbCard>
									<AppearanceSection />
								</NbCard>

								<NbCard>
									<TextSection />
								</NbCard>

								<NbCard>
									<MediaTypesSection />
								</NbCard>

								<div className="memo-save-narrow">
									<FormActions isPending={isPending} />
								</div>
							</form>
						</div>
					</div>
				</form.AppForm>
			</div>
		</div>
	);
}
