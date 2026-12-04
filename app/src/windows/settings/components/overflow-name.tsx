import { Tooltip, TooltipContent, TooltipTrigger } from "@memeover/ui/components/ui/tooltip";
import { cn } from "@memeover/ui/lib/utils";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import "./overflow-name.css";

export function OverflowName({ text, className }: { text: string; className?: string }) {
	const viewport = useRef<HTMLParagraphElement>(null);
	const [overflow, setOverflow] = useState(0);
	useEffect(() => {
		const node = viewport.current;
		if (!node) return;
		const measure = () => setOverflow(text ? Math.max(0, node.scrollWidth - node.clientWidth) : 0);
		const observer = new ResizeObserver(measure);
		observer.observe(node);
		document.fonts.addEventListener("loadingdone", measure);
		measure();
		return () => {
			observer.disconnect();
			document.fonts.removeEventListener("loadingdone", measure);
		};
	}, [text]);

	return (
		<Tooltip>
			<TooltipTrigger
				disabled={overflow === 0}
				render={
					<p
						ref={viewport}
						dir="auto"
						className={cn("memo-overflow-name", className)}
						data-name-overflows={overflow > 0 || undefined}
						style={{ "--memo-name-overflow": overflow } as CSSProperties}
						// The full name is available from the tooltip on keyboard focus as well as hover.
						tabIndex={overflow > 0 ? 0 : undefined}
					/>
				}
			>
				<span key={text}>{text}</span>
			</TooltipTrigger>
			<TooltipContent
				aria-hidden="true"
				dir="auto"
				className="max-w-[min(30rem,85vw)] wrap-anywhere"
			>
				{text}
			</TooltipContent>
		</Tooltip>
	);
}
