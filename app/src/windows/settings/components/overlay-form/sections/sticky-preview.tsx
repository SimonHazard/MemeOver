import { NbButton } from "@memeover/ui/components/branded/nb-button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
	DialogTrigger,
} from "@memeover/ui/components/ui/dialog";
import { RotateCcw } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { editorItem, editorSamples } from "@/shared/editor-samples";
import type { OverlayPart } from "@/shared/overlay-layout";
import { useAppStore } from "@/shared/store";
import { useMonitor } from "@/windows/settings/hooks/useMonitor";
import { AspectToggle } from "../../aspect-toggle";
import { POSITION_LABEL_KEYS } from "../../position-grid";
import type { PreviewAspect } from "../../position-preview";
import { PositionPreview } from "../../position-preview";
import type { ScreenTestToggle } from "../components/screen-test-button";
import { hitPart } from "../editor/geometry";
import { useOverlayFormContext } from "../form-hook";
import type { OverlaySettingsValues } from "../schema";
import { useScreenTest } from "../use-screen-test";
import { PreviewDock } from "./preview-dock";

const Editor = lazy(() => import("../editor/editor"));
const FALLBACK_MONITOR_HEIGHT = 1080;
const ANIMATED = [
	"entrance",
	"entranceMs",
	"entranceScale",
	"exitMs",
	"nameWave",
	"waveMs",
	"waveHeight",
	"waveDelay",
] as const satisfies readonly (keyof OverlaySettingsValues)[];
/** What the preview has to hold until it replays: changing it would start the entrance at once. */
const entering = ({
	entrance,
	entranceMs,
	entranceScale,
	nameWave,
	waveMs,
	waveHeight,
	waveDelay,
}: OverlaySettingsValues) => ({
	entrance,
	entranceMs,
	entranceScale,
	nameWave,
	waveMs,
	waveHeight,
	waveDelay,
});
// Lets a slider settle instead of restarting the animation at every step.
const REPLAY_DELAY_MS = 300;

/** An animation setting shows nothing on a still preview, so each change plays it. */
function ReplayOnChange({ settings, onReplay }: { settings: string; onReplay: () => void }) {
	const shown = useRef(settings);
	useEffect(() => {
		if (shown.current === settings) return;
		const timer = setTimeout(() => {
			shown.current = settings;
			onReplay();
		}, REPLAY_DELAY_MS);
		return () => clearTimeout(timer);
	}, [settings, onReplay]);
	return null;
}

/** Mirrors the page preview on the real screen, unsaved settings included. */
function PreviewOnScreen({
	values,
	aspect,
	replay,
}: {
	values: OverlaySettingsValues;
	aspect: PreviewAspect;
	replay: number;
}) {
	const { t } = useTranslation();
	const settings = useAppStore((s) => s.settings);
	const caption = t("display.preview_caption");
	const draft = useMemo(() => ({ ...settings, ...values }), [settings, values]);
	const item = useMemo(
		() =>
			editorItem(
				editorSamples.findIndex((sample) => sample.aspect === aspect),
				"Camille",
				caption,
				false,
			),
		[aspect, caption],
	);
	useScreenTest(draft, item, true, replay);
	return null;
}

export function StickyPreview({
	hero,
	onToggleHero,
	test,
}: {
	hero: boolean;
	onToggleHero: () => void;
	test: ScreenTestToggle;
}) {
	const form = useOverlayFormContext();
	const { t, i18n } = useTranslation();
	const [replay, setReplay] = useState(0);
	const [leaving, setLeaving] = useState(false);
	const [entrance, setEntrance] = useState(() => entering(form.state.values));
	const play = useCallback(() => setLeaving(true), []);
	const [open, setOpen] = useState(false);
	const dirty = useRef(false);
	const [confirm, setConfirm] = useState(false);
	function changeOpen(next: boolean) {
		if (!next && dirty.current) setConfirm(true);
		else setOpen(next);
	}
	/** The editor changes the same settings as the form, and any of them. */
	function transfer(draft: OverlaySettingsValues) {
		for (const key of Object.keys(draft) as (keyof OverlaySettingsValues)[]) {
			if (JSON.stringify(draft[key]) !== JSON.stringify(form.state.values[key]))
				form.setFieldValue(key, draft[key] as never);
		}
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
						{/* The open editor sends its own draft and sample. */}
						{test.active && !open && (
							<PreviewOnScreen values={values} aspect={previewAspect} replay={replay} />
						)}
						<ReplayOnChange
							settings={JSON.stringify(ANIMATED.map((name) => values[name]))}
							onReplay={play}
						/>
						<div className="memo-preview-frame relative" ref={preview}>
							<PositionPreview
								settings={{ ...values, ...entrance }}
								replay={replay}
								leaving={leaving}
								onLeft={() => {
									setLeaving(false);
									setEntrance(entering(values));
									setReplay((n) => n + 1);
								}}
								monitorHeight={monitor?.height ?? FALLBACK_MONITOR_HEIGHT}
								previewAspect={previewAspect}
								author="Camille"
								caption={t("display.preview_caption")}
							/>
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
												test={test}
												close={() => changeOpen(false)}
												apply={(draft) => {
													transfer(draft);
													setConfirm(false);
													setOpen(false);
												}}
												save={(draft) => {
													transfer(draft);
													// Persistence failures are reported by the mutation toast.
													void form.handleSubmit().catch(() => {});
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
							<NbButton
								className="h-auto min-h-8 max-w-full whitespace-normal"
								size="sm"
								variant="outline"
								type="button"
								onClick={play}
							>
								<RotateCcw aria-hidden="true" />
								{t("display.preview_replay")}
							</NbButton>
						</div>
					</>
				)}
			</form.Subscribe>
		</PreviewDock>
	);
}
