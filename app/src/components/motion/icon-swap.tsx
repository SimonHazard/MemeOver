import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

/** Crossfades between the icons of one button when `id` changes. */
export function IconSwap({ id, children }: { id: string; children: ReactNode }) {
	const reduced = useReducedMotion();
	const hidden = {
		opacity: 0,
		scale: reduced ? 1 : 0.8,
		filter: reduced ? "none" : "blur(2px)",
	};
	return (
		<span className="relative size-4" aria-hidden="true">
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.span
					key={id}
					className="inline-flex items-center justify-center"
					initial={hidden}
					animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
					exit={hidden}
					transition={{ type: "spring", duration: 0.18, bounce: 0 }}
				>
					{children}
				</motion.span>
			</AnimatePresence>
		</span>
	);
}
