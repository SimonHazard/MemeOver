import { memo, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { useAppStore } from "@/shared/store";
import type { FloatingReaction } from "@/shared/types";
import {
	animateOpacity,
	animateReaction,
	buildReactionKeyframes,
} from "./floating-reaction-animations";

function ReactionContent({
	reaction,
	decorative = false,
}: {
	reaction: FloatingReaction;
	decorative?: boolean;
}) {
	if (reaction.emojiUrl) {
		return (
			<img
				src={reaction.emojiUrl}
				alt={decorative ? "" : reaction.emoji}
				aria-hidden={decorative}
				draggable={false}
				style={{ height: "1em", width: "auto", display: "block" }}
			/>
		);
	}

	return decorative ? <span aria-hidden>{reaction.emoji}</span> : reaction.emoji;
}

const ReactionItem = memo(function ReactionItem({
	reaction,
	reduceMotion,
	onComplete,
}: {
	reaction: FloatingReaction;
	reduceMotion: boolean;
	onComplete: (id: string) => void;
}) {
	const keyframes = useMemo(
		() => buildReactionKeyframes(reaction, reduceMotion),
		[reaction, reduceMotion],
	);
	const ref = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const root = ref.current;
		if (!root) return;
		const main = animateOpacity(root, keyframes);
		const animations = [main, animateReaction(root, keyframes)];
		if (keyframes.child) animations.push(animateReaction(root.children[0], keyframes.child));
		const particles = keyframes.particles ?? [];
		particles.forEach((particle, i) => {
			const node = root.children[root.children.length - particles.length + i];
			animations.push(animateReaction(node, particle), animateOpacity(node, particle));
		});
		main.onfinish = () => onComplete(reaction.id);
		return () => {
			main.onfinish = null;
			for (const animation of animations) animation.cancel();
		};
	}, [keyframes, onComplete, reaction.id]);
	return (
		<div
			ref={ref}
			className="absolute select-none flex items-center justify-center"
			style={{
				left: `${reaction.leftPct}%`,
				bottom: reaction.animation === "bounce" ? "3vh" : 0,
				fontSize: `${reaction.sizeVmin}vmin`,
				lineHeight: 1,
				transformOrigin: "50% 100%",
				translate: "-50%",
			}}
		>
			{keyframes.child ? (
				<div className="flex items-center justify-center">
					<ReactionContent reaction={reaction} />
				</div>
			) : (
				<ReactionContent reaction={reaction} />
			)}
			{keyframes.particles?.map((particle) => (
				<div
					key={`${reaction.id}-${particle.id}`}
					className="absolute inset-0 flex items-center justify-center"
				>
					<ReactionContent reaction={reaction} decorative />
				</div>
			))}
		</div>
	);
});

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
function subscribeMotion(change: () => void) {
	const query = window.matchMedia("(prefers-reduced-motion: reduce)");
	query.addEventListener("change", change);
	return () => query.removeEventListener("change", change);
}

/** `leftPct` and `durationMs` are stamped at spawn-time (not render-time) so each
 *  reaction keeps a stable trajectory across re-renders / strict-mode double invokes. */
export function FloatingReactions() {
	const reactions = useAppStore((s) => s.reactions);
	const removeReaction = useAppStore((s) => s.removeReaction);
	const reduceMotion = useSyncExternalStore(subscribeMotion, reduced);

	return (
		<div data-overlay-shell className="fixed inset-0 overflow-hidden pointer-events-none z-10">
			{reactions.map((r) => (
				<ReactionItem
					key={r.id}
					reaction={r}
					reduceMotion={reduceMotion}
					onComplete={removeReaction}
				/>
			))}
		</div>
	);
}
