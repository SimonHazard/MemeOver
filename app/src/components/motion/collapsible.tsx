import { EASE_OUT } from "@memeover/ui/lib/motion";
import { cn } from "@memeover/ui/lib/utils";
import { AnimatePresence, motion, type Transition, useReducedMotion } from "framer-motion";
import { type ReactNode, useState } from "react";

export function Collapsible({
	open,
	children,
	id,
	keepMounted = false,
	sizeTransition,
}: {
	open: boolean;
	children: ReactNode;
	id?: string;
	/** Keep the closed content in the DOM so uncontrolled drafts survive a collapse. */
	keepMounted?: boolean;
	/** Override the size transition when keeping the content mounted. */
	sizeTransition?: Transition;
}) {
	const reduced = useReducedMotion() === true;
	if (keepMounted) {
		return (
			<MountedCollapsible open={open} reduced={reduced} id={id} sizeTransition={sizeTransition}>
				{children}
			</MountedCollapsible>
		);
	}
	return (
		<AnimatePresence initial={false}>
			{open && (
				<motion.div
					id={id}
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
					{/* Side room keeps focus rings and offset shadows inside the clipped area. */}
					<div className="-mx-1.5 min-h-0 overflow-hidden px-1.5">{children}</div>
				</motion.div>
			)}
		</AnimatePresence>
	);
}

function MountedCollapsible({
	open,
	reduced,
	children,
	id,
	sizeTransition,
}: {
	open: boolean;
	reduced: boolean;
	children: ReactNode;
	id?: string;
	sizeTransition?: Transition;
}) {
	const [target, setTarget] = useState(open);
	const [settled, setSettled] = useState(true);
	if (target !== open) {
		setTarget(open);
		setSettled(false);
	}
	const fade = reduced ? 0.12 : open ? 0.2 : 0.15;
	const size = sizeTransition ?? { duration: fade, ease: EASE_OUT };
	const gridTemplateRows = open ? "1fr" : "0fr";
	const opacity = open ? 1 : 0;
	return (
		<motion.div
			id={id}
			className="grid"
			initial={false}
			style={reduced ? { gridTemplateRows } : undefined}
			animate={reduced ? { opacity } : { gridTemplateRows, opacity }}
			transition={{
				gridTemplateRows: size,
				opacity: { duration: fade, ease: EASE_OUT },
			}}
			onAnimationComplete={() => setSettled(true)}
			inert={!open}
		>
			<div
				// A settled open panel stops clipping so focus rings and offset shadows reach past its
				// edge. A settled closed one leaves the tab order in engines without `inert`.
				// `relative` clips its sr-only inputs, which would otherwise lengthen the page.
				className={cn("relative min-h-0", !(open && settled) && "overflow-hidden")}
				style={{ visibility: !open && settled ? "hidden" : undefined }}
			>
				{children}
			</div>
		</motion.div>
	);
}
