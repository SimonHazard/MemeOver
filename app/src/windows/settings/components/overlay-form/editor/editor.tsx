import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { DialogDescription, DialogTitle } from "@memeover/ui/components/ui/dialog";
import { DURATION, EASE_OUT, SPRING_MEDIA_POP } from "@memeover/ui/lib/motion";
import { Redo2, Undo2 } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsToaster } from "@/components/settings-toaster";
import { editorItem, editorSamples } from "@/shared/editor-samples";
import { defaultPartStyle, type OverlayLayout, type OverlayPart } from "@/shared/overlay-layout";
import { useAppStore } from "@/shared/store";
import { settingsCloseRequests, usePageWork } from "../../../settings-close";
import { PositionPreview, type PreviewAspect } from "../../position-preview";
import { ScreenTestButton, type ScreenTestToggle } from "../components/screen-test-button";
import { useOverlayFormContext } from "../form-hook";
import type { OverlaySettingsValues } from "../schema";
import { FormActions } from "../sections/form-actions";
import { useScreenTest } from "../use-screen-test";
import { Canvas } from "./canvas";
import { Properties } from "./properties";
import "./editor.css";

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
	apply: (value: OverlayLayout) => void;
	/** Persists the draft with the rest of the form and keeps the editor open. */
	save: (value: OverlayLayout) => void;
	close: () => void;
}) {
	const { t } = useTranslation();
	const form = useOverlayFormContext();
	const settings = useAppStore((s) => s.settings);
	const [selected, select] = useState(initialPart);
	const [history, setHistory] = useState({ steps: [values.overlayLayout], at: 0 });
	const layout = history.steps[history.at];
	const modified = JSON.stringify(layout) !== JSON.stringify(values.overlayLayout);
	usePageWork(modified);
	useLayoutEffect(() => {
		dirty.current = modified;
		function transfer() {
			if (modified) apply(layout);
		}
		settingsCloseRequests.addEventListener("before-close", transfer);
		return () => {
			dirty.current = false;
			settingsCloseRequests.removeEventListener("before-close", transfer);
		};
	}, [apply, dirty, modified, layout]);
	const [guides, setGuides] = useState(true);
	const [group, setGroup] = useState(false);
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
	const stage = useRef<HTMLDivElement>(null);
	const sample = editorSamples[index];
	const [playing, setPlaying] = useState(false);
	useEffect(() => {
		if (!playing) return;
		const target = stage.current?.querySelector<HTMLElement>(".memo-preview-content");
		if (!target) return;
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		target.style.setProperty("--pop-duration", `${SPRING_MEDIA_POP.duration}s`);
		target.style.setProperty("--exit-duration", `${layout.media.exitMs ?? DURATION.exit * 1000}ms`);
		target.style.setProperty("--reduced-duration", `${DURATION.reduced}s`);
		target.style.setProperty("--popup-ease", `cubic-bezier(${EASE_OUT.join(",")})`);
		if (!values.surpriseOverlay) target.classList.add("overlay-pop");
		const delay = values.duration * 1000;
		const exit = setTimeout(() => target.classList.add("overlay-exit"), delay);
		const done = setTimeout(
			() => setPlaying(false),
			delay +
				(reduced ? DURATION.reduced * 1000 : (layout.media.exitMs ?? DURATION.exit * 1000)) +
				90,
		);
		return () => {
			clearTimeout(exit);
			clearTimeout(done);
			target.classList.remove("overlay-exit", "overlay-pop");
		};
	}, [playing, layout.media.exitMs, values.duration, values.surpriseOverlay]);
	const item = useMemo(
		() => editorItem(index, author, caption, anonymous),
		[index, author, caption, anonymous],
	);
	const draft = useMemo(
		() => ({ ...settings, ...values, overlayLayout: layout }),
		[layout, settings, values],
	);
	useScreenTest(draft, item, test.active, replay);
	useEffect(() => {
		if (!cycle) return;
		const timer = setInterval(
			() => setIndex((i) => (i + 1) % editorSamples.length),
			values.duration * 1000,
		);
		return () => clearInterval(timer);
	}, [cycle, values.duration]);
	function change(next: OverlayLayout, merge = false) {
		setPlaying(false);
		setHistory((current) => {
			const { steps, at } = current;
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
				<NbButton
					size="icon-sm"
					type="button"
					variant="outline"
					disabled={!history.at}
					onClick={() => step(-1)}
					aria-label={t("editor.undo")}
				>
					<Undo2 />
				</NbButton>
				<NbButton
					size="icon-sm"
					type="button"
					variant="outline"
					disabled={history.at === history.steps.length - 1}
					onClick={() => step(1)}
					aria-label={t("editor.redo")}
				>
					<Redo2 />
				</NbButton>
			</header>
			<div className="editor-body">
				<div className="min-w-0 space-y-3" ref={stage} data-playing={playing || undefined}>
					<DialogDescription>{t("editor.hint")}</DialogDescription>
					<Canvas
						key={replay}
						selected={selected}
						select={select}
						layout={layout}
						change={change}
						group={group}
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
						/>
					</Canvas>
					<div className="flex flex-wrap gap-x-4 gap-y-1">
						<label>
							<input type="checkbox" checked={guides} onChange={() => setGuides(!guides)} />{" "}
							{t("editor.guides")}
						</label>
						<label>
							<input type="checkbox" checked={group} onChange={() => setGroup(!group)} />{" "}
							{t("editor.group")}
						</label>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<select
							aria-label={t("editor.sample")}
							value={index}
							onChange={(e) => {
								setPlaying(false);
								setCycle(false);
								setIndex(Number(e.target.value));
							}}
						>
							{editorSamples.map((s, i) => (
								<option key={s.id} value={i}>
									{t(`editor.${s.kind}`)} · {s.aspect}
								</option>
							))}
						</select>
						<NbButton
							type="button"
							size="sm"
							variant="outline"
							aria-pressed={cycle}
							onClick={() => {
								setPlaying(false);
								setCycle(!cycle);
							}}
						>
							{cycle ? t("editor.freeze") : t("editor.cycle", { seconds: values.duration })}
						</NbButton>
						<NbButton
							type="button"
							size="sm"
							variant="outline"
							onClick={() => {
								setCycle(false);
								if (!playing) setReplay((r) => r + 1);
								setPlaying(!playing);
							}}
						>
							{playing ? t("editor.freezeFrame") : t("editor.replay", { seconds: values.duration })}
						</NbButton>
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
							<label>
								<input
									type="checkbox"
									checked={anonymous}
									onChange={() => setAnonymous(!anonymous)}
								/>{" "}
								{t("editor.anonymous")}
							</label>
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
					style={layout[selected]}
					surprise={draft.surpriseOverlay}
					baseColor={selected === "name" && !draft.surpriseOverlay ? "#ffffff" : draft.textColor}
					update={(patch, merge) =>
						change({ ...layout, [selected]: { ...layout[selected], ...patch } }, merge)
					}
					reset={() => change({ ...layout, [selected]: { ...defaultPartStyle } })}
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
				<FormActions modified={modified} onSave={() => save(layout)} />
			</footer>
			{/* The page toaster stays behind this modal. At the top, messages leave Save reachable. */}
			<SettingsToaster position="top-center" />
		</>
	);
}
