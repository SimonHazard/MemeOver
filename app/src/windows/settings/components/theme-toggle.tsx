import { Toggle } from "@memeover/ui/components/ui/toggle";
import { EASE_OUT } from "@memeover/ui/lib/motion";
import { NB_TOGGLE } from "@memeover/ui/lib/nb-classes";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/components/theme";

export function ThemeToggle() {
	const { t } = useTranslation();
	const { theme, toggleTheme } = useTheme();
	const reduced = useReducedMotion() === true;

	return (
		<Toggle
			pressed={theme === "dark"}
			onClick={(event) => {
				const bounds = event.currentTarget.getBoundingClientRect();
				toggleTheme({ x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 });
			}}
			aria-label={t("motion.toggleTheme")}
			className={NB_TOGGLE}
		>
			<span className="relative size-4" aria-hidden="true">
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.span
						key={theme}
						className="inline-flex items-center justify-center"
						initial={{ opacity: 0, scale: reduced ? 1 : 0.75, rotate: reduced ? 0 : -45 }}
						animate={{ opacity: 1, scale: 1, rotate: 0 }}
						exit={{ opacity: 0, scale: reduced ? 1 : 0.75, rotate: reduced ? 0 : 45 }}
						transition={{ duration: reduced ? 0.12 : 0.18, ease: EASE_OUT }}
					>
						{theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
					</motion.span>
				</AnimatePresence>
			</span>
		</Toggle>
	);
}
