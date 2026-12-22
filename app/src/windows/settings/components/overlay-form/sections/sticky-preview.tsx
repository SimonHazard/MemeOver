import { NbButton } from "@memeover/ui/components/branded/nb-button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
	DialogTrigger,
} from "@memeover/ui/components/ui/dialog";
import { lazy, Suspense, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { OverlayPart } from "@/shared/overlay-layout";
import { useMonitor } from "@/windows/settings/hooks/useMonitor";
import { AspectToggle } from "../../aspect-toggle";
import { POSITION_LABEL_KEYS } from "../../position-grid";
import type { PreviewAspect } from "../../position-preview";
import { PositionPreview } from "../../position-preview";
import { hitPart } from "../editor/geometry";
import { useOverlayFormContext } from "../form-hook";
import { PreviewDock } from "./preview-dock";

const Editor = lazy(() => import("../editor/editor"));
const FALLBACK_MONITOR_HEIGHT = 1080;

export function StickyPreview({ hero, onToggleHero }: { hero: boolean; onToggleHero: () => void }) {
	const form = useOverlayFormContext();
	const { t, i18n } = useTranslation();
	const [replay, setReplay] = useState(0);
	const [open, setOpen] = useState(false);
	const dirty = useRef(false);
	const [confirm, setConfirm] = useState(false);
	function changeOpen(next: boolean) {
		if (!next && dirty.current) setConfirm(true);
		else setOpen(next);
	}
	const [part, setPart] = useState<OverlayPart>("media");
	const preview = useRef<HTMLDivElement>(null);
	const monitor = useMonitor();
	const [previewAspect, setPreviewAspect] = useState<PreviewAspect>("9:16");

	return (
		<PreviewDock hero={hero} onToggleHero={onToggleHero}>
			<form.Subscribe selector={(s) => s.values}>
				{(values) => (
					<>
						<div className="memo-preview-frame relative" ref={preview}>
							<PositionPreview
								settings={values}
								replay={replay}
								monitorHeight={monitor?.height ?? FALLBACK_MONITOR_HEIGHT}
								previewAspect={previewAspect}
								author="Camille"
								caption={t("display.preview_caption")}
							/>
							<form.Field name="overlayLayout">
								{(field) => (
									<Dialog closeOnOutsidePress={false} open={open} onOpenChange={changeOpen}>
										<DialogTrigger
											render={
												<button
													type="button"
													data-edit-overlay=""
													className="group absolute top-0 left-0 aspect-video w-full cursor-zoom-in rounded-sm"
													onPointerDown={(e) =>
														setPart(
															preview.current
																? (hitPart(preview.current, e.clientX, e.clientY) ?? "media")
																: "media",
														)
													}
												/>
											}
										>
											<span className="absolute left-1 bottom-1 rounded border border-foreground bg-background px-1.5 py-0.5 text-xs font-semibold shadow-[1px_1px_0_var(--foreground)] group-hover:bg-primary group-hover:text-primary-foreground">
												{t("editor.open")}
											</span>
										</DialogTrigger>
										<DialogContent className="overlay-editor" showCloseButton={false}>
											{open && (
												<Suspense fallback={null}>
													<Editor
														values={values}
														initialPart={part}
														aspect={previewAspect}
														monitorHeight={monitor?.height ?? FALLBACK_MONITOR_HEIGHT}
														dirty={dirty}
														cancel={() => changeOpen(false)}
														apply={(layout) => {
															field.handleChange(layout);
															setConfirm(false);
															setOpen(false);
														}}
													/>
												</Suspense>
											)}
											<Dialog open={confirm} onOpenChange={setConfirm}>
												<DialogContent showCloseButton={false}>
													<DialogTitle>{t("editor.discardTitle")}</DialogTitle>
													<DialogDescription>{t("editor.discardDescription")}</DialogDescription>
													<DialogFooter>
														<NbButton type="button" onClick={() => setConfirm(false)}>
															{t("unsavedChanges.stay")}
														</NbButton>
														<NbButton
															type="button"
															variant="outline"
															onClick={() => {
																setConfirm(false);
																setOpen(false);
															}}
														>
															{t("unsavedChanges.discard")}
														</NbButton>
													</DialogFooter>
												</DialogContent>
											</Dialog>
										</DialogContent>
									</Dialog>
								)}
							</form.Field>
						</div>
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
							{values.surpriseOverlay && (
								<NbButton
									className="h-auto min-h-8 max-w-full whitespace-normal"
									size="sm"
									variant="outline"
									type="button"
									onClick={() => setReplay((n) => n + 1)}
								>
									{t("display.surprise_replay")}
								</NbButton>
							)}
						</div>
					</>
				)}
			</form.Subscribe>
		</PreviewDock>
	);
}
