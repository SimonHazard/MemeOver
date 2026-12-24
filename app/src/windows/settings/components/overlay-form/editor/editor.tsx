import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { DialogDescription, DialogTitle } from "@memeover/ui/components/ui/dialog";
import { Redo2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsToaster } from "@/components/settings-toaster";
import { editorItem, editorSamples } from "@/shared/editor-samples";
import type { OverlayPart } from "@/shared/overlay-layout";
import { useAppStore } from "@/shared/store";
import { settingsCloseRequests, usePageWork } from "../../../settings-close";
import { PositionPreview, type PreviewAspect } from "../../position-preview";
import { Hint, HintLabel, SwitchRow } from "../components/hint";
import { ScreenTestButton, type ScreenTestToggle } from "../components/screen-test-button";
import { useOverlayFormContext } from "../form-hook";
import type { OverlaySettingsValues } from "../schema";
import { FormActions } from "../sections/form-actions";
import { useScreenTest } from "../use-screen-test";
import { Canvas } from "./canvas";
import { Properties } from "./properties";
import "./editor.css";

const FORMAT_LABELS = {
	"16:9": "editor.landscape",
	"9:16": "editor.portrait",
	"1:1": "editor.square",
} as const;

export default function Editor({
	values,
	initialPart,
	aspect,
	monitorHeight,
	test,
	apply,
	save,
	dirty,
	close,
}: {
	values: OverlaySettingsValues;
	initialPart: OverlayPart;
	aspect: PreviewAspect;
	monitorHeight: number;
	dirty: { current: boolean };
	test: ScreenTestToggle;
	/** Hands the draft over to the form when the settings window closes. */
	apply: (draft: OverlaySettingsValues) => void;
	/** Persists the draft with the rest of the form and keeps the editor open. */
	save: (draft: OverlaySettingsValues) => void;
	close: () => void;
}) {
	const { t } = useTranslation();
	const form = useOverlayFormContext();
	const settings = useAppStore((s) => s.settings);
	const [selected, select] = useState(initialPart);
	const [history, setHistory] = useState({ steps: [values], at: 0 });
	const edited = history.steps[history.at];
	const { overlayLayout, textPosition } = edited;
	const placement = useMemo(() => ({ overlayLayout, textPosition }), [overlayLayout, textPosition]);
	const modified = JSON.stringify(edited) !== JSON.stringify(values);
	usePageWork(modified);
	useLayoutEffect(() => {
		dirty.current = modified;
		function transfer() {
			if (modified) apply(edited);
		}
		settingsCloseRequests.addEventListener("before-close", transfer);
		return () => {
			dirty.current = false;
			settingsCloseRequests.removeEventListener("before-close", transfer);
		};
	}, [apply, dirty, modified, edited]);
	const [guides, setGuides] = useState(true);
	const [linked, setLinked] = useState(() => {
		const { avatar, name } = values.overlayLayout;
		return avatar.atX === name.atX && avatar.atY === name.atY;
	});
	const [index, setIndex] = useState(() =>
		Math.max(
			0,
			editorSamples.findIndex((s) => s.aspect === aspect),
		),
	);
	const [cycle, setCycle] = useState(false);
	const [author, setAuthor] = useState("Camille");
	const [caption, setCaption] = useState(t("display.preview_caption"));
	const [anonymous, setAnonymous] = useState(false);
	const [replay, setReplay] = useState(0);
	const sample = editorSamples[index];
	const [playing, setPlaying] = useState(false);
	const [leaving, setLeaving] = useState(false);
	useEffect(() => {
		if (!playing) return;
		setLeaving(false);
		const timer = setTimeout(() => setLeaving(true), values.duration * 1000);
		return () => clearTimeout(timer);
	}, [playing, values.duration]);
	const item = useMemo(
		() => editorItem(index, author, caption, anonymous),
		[index, author, caption, anonymous],
	);
	const draft = useMemo(() => ({ ...settings, ...edited }), [settings, edited]);
	useScreenTest(draft, item, test.active, replay);
	useEffect(() => {
		if (!cycle) return;
		const timer = setInterval(
			() => setIndex((i) => (i + 1) % editorSamples.length),
			values.duration * 1000,
		);
		return () => clearInterval(timer);
	}, [cycle, values.duration]);
	function change(patch: Partial<OverlaySettingsValues>, merge = false) {
		setPlaying(false);
		setHistory((current) => {
			const { steps, at } = current;
			const next = { ...steps[at], ...patch };
			if (JSON.stringify(next) === JSON.stringify(steps[at])) return current;
			const result = steps.slice(0, merge && at > 0 ? at : at + 1);
			if (result.length >= 80) result.splice(1, 1);
			result.push(next);
			return { steps: result, at: result.length - 1 };
		});
	}
	const step = useCallback((delta: number) => {
		setHistory((h) => ({ ...h, at: Math.max(0, Math.min(h.steps.length - 1, h.at + delta)) }));
	}, []);
	useEffect(() => {
		function shortcut(e: KeyboardEvent) {
			if (
				!(e.ctrlKey || e.metaKey) ||
				(e.target instanceof HTMLInputElement && e.target.type === "text") ||
				e.target instanceof HTMLTextAreaElement
			)
				return;
			const key = e.key.toLowerCase();
			if (key !== "z" && key !== "y") return;
			e.preventDefault();
			step(key === "y" || e.shiftKey ? 1 : -1);
		}
		window.addEventListener("keydown", shortcut);
		return () => window.removeEventListener("keydown", shortcut);
	}, [step]);
	return (
		<>
			<header className="flex flex-wrap items-center gap-2">
				<DialogTitle className="mr-auto">{t("editor.title")}</DialogTitle>
				<Hint text={t("editor.undoHint")} shortcut="mod+z">
					{(describedBy) => (
						<NbButton
							size="icon-sm"
							type="button"
							variant="outline"
							disabled={!history.at}
							onClick={() => step(-1)}
							aria-label={t("editor.undo")}
							aria-describedby={describedBy}
						>
							<Undo2 aria-hidden="true" />
						</NbButton>
					)}
				</Hint>
				<Hint text={t("editor.redoHint")} shortcut="mod+y">
					{(describedBy) => (
						<NbButton
							size="icon-sm"
							type="button"
							variant="outline"
							disabled={history.at === history.steps.length - 1}
							onClick={() => step(1)}
							aria-label={t("editor.redo")}
							aria-describedby={describedBy}
						>
							<Redo2 aria-hidden="true" />
						</NbButton>
					)}
				</Hint>
			</header>
			<div className="editor-body">
				<div className="min-w-0 space-y-3" data-playing={playing || undefined}>
					<DialogDescription className="text-pretty">{t("editor.hint")}</DialogDescription>
					<Canvas
						key={replay}
						selected={selected}
						select={select}
						placement={placement}
						lettering={edited.authorStyle === "lettering"}
						change={change}
						linked={linked}
						guides={guides}
					>
						<PositionPreview
							settings={draft}
							monitorHeight={monitorHeight}
							author={author}
							caption={caption}
							anonymous={anonymous}
							avatarUrl={item.author_avatar_url}
							previewAspect={sample.aspect}
							sampleSrc={sample.src}
							sampleWidth={sample.width}
							video={sample.kind === "video"}
							replay={playing ? replay : 0}
							leaving={playing && leaving}
							onLeft={() => setPlaying(false)}
						/>
					</Canvas>
					<div className="flex flex-wrap gap-x-5 gap-y-2">
						<SwitchRow
							label={t("editor.guides")}
							hint={t("editor.guidesHint")}
							checked={guides}
							onCheckedChange={setGuides}
						/>
						<SwitchRow
							label={t("editor.linked")}
							hint={t("editor.linkedHint")}
							checked={linked}
							onCheckedChange={setLinked}
						/>
					</div>
					<div className="editor-sample">
						<Hint text={t("editor.sampleHint")}>
							{(describedBy) => (
								<label className="flex items-center gap-2">
									<HintLabel className="shrink-0">{t("editor.sample")}</HintLabel>
									<select
										aria-label={t("editor.sample")}
										aria-describedby={describedBy}
										value={index}
										onChange={(e) => {
											setPlaying(false);
											setCycle(false);
											setIndex(Number(e.target.value));
										}}
									>
										{editorSamples.map((s, i) => (
											<option key={s.id} value={i}>
												{t(`editor.${s.kind}`)} · {t(FORMAT_LABELS[s.aspect])}
											</option>
										))}
									</select>
								</label>
							)}
						</Hint>
						<Hint text={t("editor.cycleHint", { seconds: values.duration })}>
							{(describedBy) => (
								<NbButton
									type="button"
									size="sm"
									variant="outline"
									aria-pressed={cycle}
									aria-describedby={describedBy}
									onClick={() => {
										setPlaying(false);
										setCycle(!cycle);
									}}
								>
									{t(cycle ? "editor.freeze" : "editor.cycle")}
								</NbButton>
							)}
						</Hint>
						<Hint text={t("editor.replayHint", { seconds: values.duration })}>
							{(describedBy) => (
								<NbButton
									type="button"
									size="sm"
									variant="outline"
									aria-describedby={describedBy}
									onClick={() => {
										setCycle(false);
										if (!playing) setReplay((r) => r + 1);
										setPlaying(!playing);
									}}
								>
									{t(playing ? "editor.freezeFrame" : "editor.replay")}
								</NbButton>
							)}
						</Hint>
					</div>
					<details>
						<summary className="cursor-pointer font-semibold">{t("editor.example")}</summary>
						<div className="grid gap-2 mt-2">
							<label>
								{t("editor.name")}
								<input
									type="text"
									maxLength={64}
									disabled={anonymous}
									value={author}
									onChange={(e) => setAuthor(e.target.value)}
								/>
							</label>
							<SwitchRow
								label={t("editor.anonymous")}
								hint={t("editor.anonymousHint")}
								checked={anonymous}
								onCheckedChange={setAnonymous}
							/>
							<label>
								{t("editor.caption")}
								<textarea
									rows={2}
									maxLength={500}
									value={caption}
									onChange={(e) => setCaption(e.target.value)}
								/>
							</label>
						</div>
					</details>
				</div>
				<Properties
					selected={selected}
					select={select}
					values={edited}
					linked={linked}
					change={change}
				/>
			</div>
			<footer className="flex flex-wrap items-center gap-2 border-t pt-3">
				<NbButton type="button" size="sm" variant="ghost" onClick={close}>
					{t("editor.close")}
				</NbButton>
				<p className="min-w-0 flex-1 text-end text-xs text-muted-foreground">
					{test.active ? (
						t("editor.local")
					) : (
						// A failed save leaves the draft in the form, which is still not saved.
						<form.Subscribe selector={(s) => s.isDefaultValue}>
							{(saved) => (modified || !saved) && t("editor.unsaved")}
						</form.Subscribe>
					)}
				</p>
				<ScreenTestButton test={test} />
				<FormActions modified={modified} onSave={() => save(edited)} />
			</footer>
			{/* The page toaster stays behind this modal. At the top, messages leave Save reachable. */}
			<SettingsToaster position="top-center" />
		</>
	);
}
