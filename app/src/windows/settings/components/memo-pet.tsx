import { useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import memo from "../assets/memo.svg";

const STOPS = ["center", "left", "right", "upper-left", "lower-right"] as const;
type Reaction = "hop" | "wiggle";

export function MemoPet() {
	const reducedMotion = useReducedMotion();
	const button = useRef<HTMLButtonElement>(null);
	const [stop, setStop] = useState(0);
	const [reaction, setReaction] = useState<Reaction | null>(null);
	const nextReaction = useRef<Reaction>("hop");

	useEffect(() => {
		if (reducedMotion) return;
		let timer: number;
		function wander() {
			if (!document.hidden && !button.current?.matches(":hover, :focus-visible")) {
				const step = 1 + Math.floor(Math.random() * (STOPS.length - 1));
				setStop((previous) => (previous + step) % STOPS.length);
			}
			timer = window.setTimeout(wander, 9_000 + Math.random() * 6_000);
		}
		timer = window.setTimeout(wander, 6_000);
		return () => window.clearTimeout(timer);
	}, [reducedMotion]);

	useEffect(() => {
		if (!reaction) return;
		const timer = window.setTimeout(() => setReaction(null), 650);
		return () => window.clearTimeout(timer);
	}, [reaction]);

	return (
		<div className="memo-pet-stage">
			<span aria-hidden="true" className="memo-pet-spark">
				✦
			</span>
			<div className="memo-pet-track" data-stop={STOPS[stop]}>
				{/* WKWebView can skip native buttons without an explicit tab stop. */}
				<button
					ref={button}
					type="button"
					tabIndex={0}
					className="memo-pet"
					aria-label="Memo"
					data-reaction={reaction ?? undefined}
					onClick={() => {
						setReaction(nextReaction.current);
						nextReaction.current = nextReaction.current === "hop" ? "wiggle" : "hop";
					}}
				>
					<img src={memo} alt="" width={256} height={256} draggable={false} />
				</button>
			</div>
		</div>
	);
}
