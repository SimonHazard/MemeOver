import { NbButton } from "@memeover/ui/components/branded/nb-button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@memeover/ui/components/ui/dialog";
import { Info, Pencil, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { editorItem, editorSamples } from "@/shared/editor-samples";
import type { OverlayPart } from "@/shared/overlay-layout";
import { useAppStore } from "@/shared/store";
import { useMonitor } from "@/windows/settings/hooks/useMonitor";
import { AspectToggle } from "../../aspect-toggle";
import type { PreviewAspect } from "../../position-preview";
import { PositionPreview } from "../../position-preview";
import type { ScreenTestToggle } from "../components/screen-test-button";
import { hitPart } from "../editor/geometry";
import { useOverlayFormContext } from "../form-hook";
import type { OverlaySettingsValues } from "../schema";
import { useEditorMorph } from "../use-editor-morph";
import { useScreenTest } from "../use-screen-test";
import { PreviewDock } from "./preview-dock";

type EditorModule = typeof import("../editor/editor");
let Editor: EditorModule["default"] | undefined;
let loading: Promise<void> | undefined;
/** The dialog opens once its content is ready: an empty one would have nothing to grow into. */
function loadEditor() {
	loading ??= import("../editor/editor").then(
		(module) => {
			Editor = module.default;
		},
		(error) => {
			loading = undefined;
			throw error;
		},
	);
	return loading;
}
const preloadEditor = () => void loadEditor().catch(() => {});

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

const sampleIndex = (aspect: PreviewAspect) =>
	editorSamples.findIndex((sample) => sample.aspect === aspect);
/** The page shows the sample the editor opens with, so the same picture grows into it. */
const pageItem = (aspect: PreviewAspect, caption: string) =>
	editorItem(sampleIndex(aspect), "Camille", caption, false);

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
	const item = useMemo(() => pageItem(aspect, caption), [aspect, caption]);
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
	const { t } = useTranslation();
	const [replay, setReplay] = useState(0);
	const [leaving, setLeaving] = useState(false);
	const [entrance, setEntrance] = useState(() => entering(form.state.values));
	const play = useCallback(() => setLeaving(true), []);
	const [open, setOpen] = useState(false);
	/** Counts the openings, so reopening during the way back starts from the saved settings. */
	const [session, setSession] = useState(0);
	/** Stays true until the closed editor is back in its place. */
	const [present, setPresent] = useState(false);
	const opener = useRef<HTMLElement>(null);
	const { preview, dialog, play: morph } = useEditorMorph();
	const dirty = useRef(false);
	const [confirm, setConfirm] = useState(false);
	useEffect(() => {
		// Older WebKit has no idle callback.
		if (!("requestIdleCallback" in window)) {
			const timer = setTimeout(preloadEditor, 1000);
			return () => clearTimeout(timer);
		}
		const idle = window.requestIdleCallback(preloadEditor);
		return () => window.cancelIdleCallback(idle);
	}, []);
	// Before the first paint of the dialog, and again when it is reopened on its way back.
	useLayoutEffect(() => {
		if (session) morph(true);
	}, [session, morph]);
	function openEditor(target: HTMLElement, clicked: OverlayPart) {
		opener.current = target;
		function show() {
			setPart(clicked);
			setSession((n) => n + 1);
			setPresent(true);
			setOpen(true);
		}
		if (Editor) show();
		else void loadEditor().then(show);
	}
	function closeEditor() {
		morph(false);
		// The dialog waits for the animations that start in the same task as its closing.
		flushSync(() => {
			setConfirm(false);
			setOpen(false);
		});
	}
	function requestClose() {
		if (dirty.current) setConfirm(true);
		else closeEditor();
	}
	/** The editor changes the same settings as the form, and any of them. */
	function transfer(draft: OverlaySettingsValues) {
		for (const key of Object.keys(draft) as (keyof OverlaySettingsValues)[]) {
			if (JSON.stringify(draft[key]) !== JSON.stringify(form.state.values[key]))
				form.setFieldValue(key, draft[key] as never);
		}
	}
	const [part, setPart] = useState<OverlayPart>("media");
	const monitor = useMonitor();
	const [previewAspect, setPreviewAspect] = useState<PreviewAspect>("9:16");
	const caption = t("display.preview_caption");
	const item = pageItem(previewAspect, caption);

	return (
		<PreviewDock hero={hero} onToggleHero={onToggleHero}>
			<form.Subscribe selector={(s) => s.values}>
				{(values) => (
					<>
						{/* The open editor sends its own draft and sample. */}
						{test.active && !present && (
							<PreviewOnScreen values={values} aspect={previewAspect} replay={replay} />
						)}
						<ReplayOnChange
							settings={JSON.stringify(ANIMATED.map((name) => values[name]))}
							onReplay={play}
						/>
						<div
							className="memo-preview-frame relative"
							ref={preview}
							onPointerEnter={preloadEditor}
						>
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
								author={item.author_username}
								caption={caption}
								avatarUrl={item.author_avatar_url}
								sampleSrc={editorSamples[sampleIndex(previewAspect)].src}
							/>
							{/* Opens on the clicked element. The button below does the rest from the keyboard. */}
							<button
								type="button"
								tabIndex={-1}
								className="memo-preview-open"
								aria-label={t("editor.openAt")}
								aria-haspopup="dialog"
								onClick={(event) =>
									openEditor(
										event.currentTarget,
										(event.detail &&
											preview.current &&
											hitPart(preview.current, event.clientX, event.clientY)) ||
											"media",
									)
								}
							>
								<span className="memo-preview-slot" />
							</button>
							<Dialog
								closeOnOutsidePress={false}
								open={open}
								onOpenChange={(next) => {
									if (!next) requestClose();
								}}
								onOpenChangeComplete={setPresent}
							>
								<DialogContent
									ref={dialog}
									className="overlay-editor"
									showCloseButton={false}
									finalFocus={() => opener.current}
								>
									{present && Editor && (
										<Editor
											key={session}
											values={values}
											initialPart={part}
											aspect={previewAspect}
											monitorHeight={monitor?.height ?? FALLBACK_MONITOR_HEIGHT}
											dirty={dirty}
											test={test}
											close={requestClose}
											apply={(draft) => {
												// A discarded draft stays mounted until the editor is gone.
												if (!open) return;
												transfer(draft);
												closeEditor();
											}}
											save={(draft) => {
												if (!open) return;
												transfer(draft);
												// Persistence failures are reported by the mutation toast.
												void form.handleSubmit().catch(() => {});
											}}
										/>
									)}
									<Dialog open={confirm} onOpenChange={setConfirm}>
										<DialogContent showCloseButton={false}>
											<DialogTitle>{t("editor.discardTitle")}</DialogTitle>
											<DialogDescription>{t("editor.discardDescription")}</DialogDescription>
											<DialogFooter>
												<NbButton type="button" onClick={() => setConfirm(false)}>
													{t("unsavedChanges.stay")}
												</NbButton>
												<NbButton type="button" variant="outline" onClick={closeEditor}>
													{t("unsavedChanges.discard")}
												</NbButton>
											</DialogFooter>
										</DialogContent>
									</Dialog>
								</DialogContent>
							</Dialog>
						</div>
						<div className="memo-preview-foot">
							<div className="memo-preview-edit">
								<p className="memo-preview-hint">
									<Info aria-hidden="true" />
									{t("display.preview_edit_hint")}
								</p>
								<NbButton
									type="button"
									size="sm"
									variant="outline"
									aria-haspopup="dialog"
									onPointerEnter={preloadEditor}
									onFocus={preloadEditor}
									onClick={(event) => openEditor(event.currentTarget, "media")}
								>
									<Pencil aria-hidden="true" />
									{t("editor.open")}
								</NbButton>
							</div>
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
