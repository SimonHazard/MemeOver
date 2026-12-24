import { NbButton } from "@memeover/ui/components/branded/nb-button";
import { MonitorPlay, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { showOverlay } from "@/shared/overlay-window";
import { useAppStore } from "@/shared/store";
import { Hint } from "./hint";

export interface ScreenTestToggle {
	active: boolean;
	toggle: () => Promise<void>;
}

/** One screen test shared by the page and the editor, so opening the editor keeps it running. */
export function useScreenTestToggle(desktopEnabled: boolean): ScreenTestToggle {
	const { t } = useTranslation();
	const alive = useAppStore((s) => s.overlayHealth === "alive");
	const [on, setOn] = useState(false);
	const active = on && alive && desktopEnabled;

	// A closed overlay ends the test, rather than resuming it whenever the overlay comes back.
	useEffect(() => (alive ? () => setOn(false) : undefined), [alive]);

	async function toggle() {
		if (active) {
			setOn(false);
			return;
		}
		if (!desktopEnabled) {
			toast.info(t("overlaySample.streamOnly"));
			return;
		}
		if (!alive) {
			try {
				await showOverlay();
			} catch {
				toast.error(t("overlaySample.openError"));
				return;
			}
		}
		setOn(true);
	}

	return { active, toggle };
}

export function ScreenTestButton({ test }: { test: ScreenTestToggle }) {
	const { t } = useTranslation();
	const label = test.active ? t("editor.stop") : t("overlaySample.title");
	return (
		<Hint text={t(test.active ? "editor.stopHint" : "overlaySample.titleHint")}>
			{(describedBy) => (
				<NbButton
					type="button"
					size="sm"
					data-screen-test-toggle=""
					variant="outline"
					// Green like the live overlay status: yellow stays for Save, right beside it.
					className={test.active ? "bg-emerald-400 text-black hover:bg-emerald-400/90" : undefined}
					aria-describedby={describedBy}
					onClick={() => void test.toggle()}
				>
					{test.active ? <Square aria-hidden="true" /> : <MonitorPlay aria-hidden="true" />}
					<span className="max-[36rem]:sr-only">{label}</span>
				</NbButton>
			)}
		</Hint>
	);
}
