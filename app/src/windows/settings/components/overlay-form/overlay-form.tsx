import { NbCard } from "@memeover/ui/components/branded/nb-card";
import { lazy, Suspense, useId } from "react";
import { desktopPlaybackEnabled } from "@/shared/stream-destination";
import type { Settings } from "@/shared/types";
import { FullscreenCompatibilityNotice } from "./fullscreen-compatibility-notice";
import { AppearanceSection } from "./sections/appearance-section";
import { FormActions } from "./sections/form-actions";
import { MediaTypesSection } from "./sections/media-types-section";
import { NotificationsSection } from "./sections/notifications-section";
import { OverlayToolbar } from "./sections/overlay-toolbar";
import { PlacementSection } from "./sections/placement-section";
import { ProfilesSection } from "./sections/profiles-section";
import { ReactionsSection } from "./sections/reactions-section";
import { StickyPreview } from "./sections/sticky-preview";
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
	const formId = useId();

	return (
		<div className="memo-page memo-display">
			<div className="mx-auto max-w-6xl">
				<form.AppForm>
					<OverlayToolbar desktopEnabled={desktopPlaybackEnabled(initialData)}>
						<ProfilesSection onApplyProfile={saveAndApplyValues} />
						<FormActions isPending={isPending} formId={formId} />
					</OverlayToolbar>
					<FullscreenCompatibilityNotice />
					<div className="memo-display-grid">
						<aside className="memo-preview-column">
							<StickyPreview />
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
									<MediaTypesSection />
								</NbCard>

								<NbCard>
									<TimingSoundSection />
								</NbCard>

								<NbCard>
									<AppearanceSection />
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
