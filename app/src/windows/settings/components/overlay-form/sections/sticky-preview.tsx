import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMonitor } from "@/windows/settings/hooks/useMonitor";
import { AspectToggle } from "../../aspect-toggle";
import { POSITION_LABEL_KEYS } from "../../position-grid";
import type { PreviewAspect } from "../../position-preview";
import { PositionPreview } from "../../position-preview";
import { useOverlayFormContext } from "../form-hook";
import { PreviewDock } from "./preview-dock";

const FALLBACK_MONITOR_HEIGHT = 1080;

export function StickyPreview() {
	const form = useOverlayFormContext();
	const { t, i18n } = useTranslation();
	const monitor = useMonitor();
	const [previewAspect, setPreviewAspect] = useState<PreviewAspect>("9:16");

	return (
		<PreviewDock>
			<form.Subscribe selector={(s) => s.values}>
				{(values) => (
					<>
						<PositionPreview
							settings={values}
							monitorHeight={monitor?.height ?? FALLBACK_MONITOR_HEIGHT}
							previewAspect={previewAspect}
							author="Camille"
							caption={t("display.preview_caption")}
						/>
						<div className="memo-preview-foot">
							<p className="memo-preview-summary">
								{t("display.preview_summary", {
									size: values.mediaSize,
									position: t(POSITION_LABEL_KEYS[values.position]).toLocaleLowerCase(
										i18n.language,
									),
									duration: values.duration,
									opacity: values.mediaOpacity,
								})}
							</p>
							<AspectToggle value={previewAspect} onChange={setPreviewAspect} />
						</div>
					</>
				)}
			</form.Subscribe>
		</PreviewDock>
	);
}
