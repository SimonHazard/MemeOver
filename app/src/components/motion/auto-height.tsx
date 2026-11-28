import { cn } from "@memeover/ui/lib/utils";
import { motion, useReducedMotion } from "framer-motion";
import { type ReactNode, useLayoutEffect, useState } from "react";

/**
 * Follows the height of content that swaps between states of different sizes.
 * Padding belongs in `contentClassName` so the measurement includes it.
 */
export function AutoHeight({
	children,
	className,
	contentClassName,
}: {
	children: ReactNode;
	className?: string;
	contentClassName?: string;
}) {
	const reduced = useReducedMotion() === true;
	const [content, setContent] = useState<HTMLDivElement | null>(null);
	const [height, setHeight] = useState<number | null>(null);
	useLayoutEffect(() => {
		if (!content) return;
		const observer = new ResizeObserver(() => setHeight(content.offsetHeight));
		observer.observe(content);
		return () => observer.disconnect();
	}, [content]);
	return (
		<motion.div
			className={cn("overflow-hidden", className)}
			initial={false}
			// Until the first measurement the box sizes itself, which avoids a jump from zero.
			animate={{ height: height ?? "auto" }}
			transition={reduced ? { duration: 0 } : { type: "spring", duration: 0.3, bounce: 0 }}
		>
			{/* `relative` anchors states that AnimatePresence pops out of the flow while they exit. */}
			<div ref={setContent} className={cn("relative", contentClassName)}>
				{children}
			</div>
		</motion.div>
	);
}
