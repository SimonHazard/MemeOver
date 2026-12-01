import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AspectToggle } from "../../aspect-toggle";
import { POSITION_LABEL_KEYS } from "../../position-grid";
import type { PreviewAspect } from "../../position-preview";
import { PositionPreview } from "../../position-preview";
import { useOverlayFormContext } from "../form-hook";
import { PreviewDock } from "./preview-dock";

export function StickyPreview() {
	const form = useOverlayFormContext();
	const { t, i18n } = useTranslation();
	const [previewAspect, setPreviewAspect] = useState<PreviewAspect>("9:16");

	return (
		<PreviewDock>
			<form.Subscribe
				selector={(s) =>
					[
						s.values.position,
						s.values.mediaSize,
						s.values.duration,
						s.values.mediaOpacity,
						s.values.positionOffsetX,
						s.values.positionOffsetY,
					] as const
				}
			>
				{([position, mediaSize, duration, opacity, offsetX, offsetY]) => (
					<>
						<PositionPreview
							position={position}
							mediaSize={mediaSize}
							offsetX={offsetX}
							offsetY={offsetY}
							previewAspect={previewAspect}
							label={t("display.preview_media")}
						/>
						<p className="memo-preview-summary">
							{t("display.preview_summary", {
								size: mediaSize,
								position: t(POSITION_LABEL_KEYS[position]).toLocaleLowerCase(i18n.language),
								duration,
								opacity,
							})}
						</p>
					</>
				)}
			</form.Subscribe>
			<div className="memo-preview-ratios">
				<AspectToggle value={previewAspect} onChange={setPreviewAspect} />
			</div>
		</PreviewDock>
	);
}
