import { EASE_OUT } from "@memeover/ui/lib/motion";
import { cn } from "@memeover/ui/lib/utils";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useState } from "react";

export function Collapsible({
	open,
	children,
	keepMounted = false,
}: {
	open: boolean;
	children: ReactNode;
	/** Keep the closed content in the DOM so uncontrolled drafts survive a collapse. */
	keepMounted?: boolean;
}) {
	const reduced = useReducedMotion() === true;
	if (keepMounted) {
		return (
			<MountedCollapsible open={open} reduced={reduced}>
				{children}
			</MountedCollapsible>
		);
	}
	return (
		<AnimatePresence initial={false}>
			{open && (
				<motion.div
					className="grid"
					initial={{ gridTemplateRows: reduced ? "1fr" : "0fr", opacity: 0 }}
					animate={{
						gridTemplateRows: "1fr",
						opacity: 1,
						transition: { duration: reduced ? 0.12 : 0.2, ease: EASE_OUT },
					}}
					exit={{
						gridTemplateRows: reduced ? "1fr" : "0fr",
						opacity: 0,
						transition: { duration: reduced ? 0.12 : 0.15, ease: EASE_OUT },
					}}
				>
					<div className="min-h-0 overflow-hidden">{children}</div>
				</motion.div>
			)}
		</AnimatePresence>
	);
}

function MountedCollapsible({
	open,
	reduced,
	children,
}: {
	open: boolean;
	reduced: boolean;
	children: ReactNode;
}) {
	const [target, setTarget] = useState(open);
	const [settled, setSettled] = useState(true);
	if (target !== open) {
		setTarget(open);
		setSettled(false);
	}
	const fade = reduced ? 0.12 : open ? 0.2 : 0.15;
	return (
		<motion.div
			className="grid"
			initial={false}
			animate={{ gridTemplateRows: open ? "1fr" : "0fr", opacity: open ? 1 : 0 }}
			transition={{
				gridTemplateRows: { duration: reduced ? 0 : fade, ease: EASE_OUT },
				opacity: { duration: fade, ease: EASE_OUT },
			}}
			onAnimationComplete={() => setSettled(true)}
			inert={!open}
		>
			<div
				// A settled open panel stops clipping so focus rings and offset shadows reach past its
				// edge. A settled closed one leaves the tab order in engines without `inert`.
				className={cn("min-h-0", !(open && settled) && "overflow-hidden")}
				style={{ visibility: !open && settled ? "hidden" : undefined }}
			>
				{children}
			</div>
		</motion.div>
	);
}
