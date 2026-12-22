import { Keyboard } from "lucide-react";
import { useTranslation } from "react-i18next";
import { RegisterSection } from "../register-section";
import { ShortcutsList } from "./shortcuts-list";

export function ShortcutsSection() {
	const { t } = useTranslation();

	return (
		<RegisterSection title={t("shortcuts.title")} icon={Keyboard}>
			<div className="memo-register-detail">
				<p className="max-w-[65ch] text-xs leading-relaxed text-pretty font-text text-muted-foreground">
					{t("shortcuts.hint")}
				</p>
			</div>
			<ShortcutsList />
		</RegisterSection>
	);
}
