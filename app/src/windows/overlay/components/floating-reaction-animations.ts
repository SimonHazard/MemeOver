import type { FloatingReaction } from "@/shared/types";

// Motion 14 easing samples. Mixed-axis presets need different progress on
// each axis, but additive transform animations force Chrome off the compositor.
const easing = {
	linear: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
	easeOut: [0, 0.1606, 0.3084, 0.4452, 0.5709, 0.6846, 0.7851, 0.8704, 0.9377, 0.983, 1],
	easeIn: [0, 0.017, 0.0623, 0.1296, 0.2149, 0.3154, 0.4291, 0.5548, 0.6916, 0.8394, 1],
	easeInOut: [0, 0.0197, 0.0817, 0.1874, 0.3319, 0.5, 0.6681, 0.8126, 0.9183, 0.9803, 1],
	circIn: [0, 0.005, 0.0202, 0.0461, 0.0835, 0.134, 0.2, 0.2859, 0.4, 0.5641, 1],
	circOut: [0, 0.4359, 0.6, 0.7141, 0.8, 0.866, 0.9165, 0.9539, 0.9798, 0.995, 1],
	backOut: [0, 0.4001, 0.6883, 0.8843, 1.0055, 1.0673, 1.0845, 1.0711, 1.0418, 1.0122, 1],
};
type Ease = keyof typeof easing;
type Timing = { duration: number; times: number[]; ease: Ease | Ease[] };
type Transition = Timing | (Record<string, Timing> & { times?: never });
type Track = {
	initial: Record<string, number | string>;
	animate: Record<string, Array<number | string>>;
	transition: Transition;
};
type ReactionKeyframes = Track & { child?: Track; particles?: Array<Track & { id: string }> };

// Each node has a single time grid. Bake mixed curves once at spawn;
// straight travel, waves and particles use native easing directly.
export function animateReaction(node: Element, { animate, transition }: Track): Animation {
	const timingFor = (key: string): Timing => (transition.times ? transition : transition[key]);
	const { duration, times } = timingFor("x");
	const keys = ["x", "y", "scale", "scaleX", "scaleY", "rotate"].filter((key) => animate[key]);
	const common = timingFor("x").ease;
	const uniform = keys.every((key) => timingFor(key).ease === common);
	const native: Partial<Record<Ease, string>> = {
		linear: "linear",
		easeOut: "ease-out",
		easeInOut: "ease-in-out",
	};
	const nativeEase = uniform && typeof common === "string" ? native[common] : undefined;
	const steps = nativeEase ? 1 : 10;
	const frames: Keyframe[] = [];
	const tracks = keys.map((key) => ({
		fn: key === "x" ? "translateX" : key === "y" ? "translateY" : key,
		unit: key === "x" ? "vw" : key === "y" ? "vh" : key === "rotate" ? "deg" : "",
		values: animate[key].map((value) => Number.parseFloat(String(value))),
		ease: timingFor(key).ease,
	}));
	for (let i = 0; i < times.length - 1; i++) {
		for (let j = i === 0 ? 0 : 1; j <= steps; j++) {
			let transform = "";
			for (const { fn, unit, values, ease } of tracks) {
				const progress = nativeEase ? j : easing[Array.isArray(ease) ? ease[i] : ease][j];
				const value = values[i] + (values[i + 1] - values[i]) * progress;
				transform += ` ${fn}(${value}${unit})`;
			}
			frames.push({
				offset: j === steps ? times[i + 1] : times[i] + ((times[i + 1] - times[i]) * j) / steps,
				transform,
				easing: nativeEase ?? "linear",
			});
		}
	}
	return node.animate(frames, { duration: duration * 1000, fill: "both" });
}

export function animateOpacity(node: Element, { animate, transition }: Track) {
	const { times, duration, ease } = transition.times ? transition : transition.opacity;
	return node.animate(
		{
			opacity: animate.opacity.map(Number),
			offset: times,
			easing: ease === "easeOut" ? "ease-out" : "linear",
		},
		{ duration: duration * 1000, fill: "both" },
	);
}

const FIREWORK_PARTICLES = [
	{ id: "up-left", x: -8, y: -7, rotate: -28 },
	{ id: "up-right", x: 8, y: -8, rotate: 24 },
	{ id: "left", x: -11, y: 1, rotate: -16 },
	{ id: "right", x: 11, y: 0, rotate: 18 },
	{ id: "top", x: 0, y: -11, rotate: 8 },
] as const;

function clampProgress(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value / 100));
}

function sampledOpacity(
	times: number[],
	fadeIn: number,
	fadeOut: number,
	maxOpacity: number,
): number[] {
	return times.map((time) => {
		if (time <= fadeIn) return maxOpacity * (time / fadeIn);
		if (time >= fadeOut) return maxOpacity * Math.max(0, (1 - time) / (1 - fadeOut));
		return maxOpacity;
	});
}

function bounceEaseSegments(times: number[]): Array<"circIn" | "circOut"> {
	return times.slice(1).map((_, index) => (index % 2 === 0 ? "circOut" : "circIn"));
}

export function buildReactionKeyframes(
	reaction: FloatingReaction,
	reduceMotion: boolean,
): ReactionKeyframes {
	const fadeIn = clampProgress(reaction.fadeInPct, 0.02, 0.4);
	const fadeOut = clampProgress(reaction.fadeOutPct, Math.max(0.55, fadeIn + 0.1), 0.95);
	const amp = reaction.amplitudeVw;
	const direction = reaction.direction;
	const rotate = reaction.rotationDeg;
	const maxOpacity = reaction.opacityPct / 100;
	const duration = reaction.durationMs / 1000;

	if (reduceMotion) {
		const times = [0, fadeIn, fadeOut, 1];
		return {
			initial: { x: "0vw", y: "0vh", opacity: 0, rotate: 0, scale: 0.97 },
			animate: {
				x: ["0vw", "0vw", "0vw", "0vw"],
				y: ["0vh", "0vh", "0vh", "0vh"],
				opacity: [0, maxOpacity, maxOpacity, 0],
				rotate: [0, 0, 0, 0],
				scale: [0.97, 1, 1, 0.97],
			},
			transition: { duration, ease: "easeOut", times },
		};
	}

	if (reaction.animation === "serpentine") {
		const verticalTimes = [0, fadeIn, fadeOut, 1];
		const waveTimes = [0, 0.08, 0.24, 0.4, 0.56, 0.72, 0.88, 1];
		const x = [
			"0vw",
			`${amp}vw`,
			`${-amp}vw`,
			`${amp}vw`,
			`${-amp}vw`,
			`${amp}vw`,
			`${-amp}vw`,
			"0vw",
		];
		const childRotate = [
			0,
			rotate * 0.1,
			-rotate * 0.1,
			rotate * 0.1,
			-rotate * 0.1,
			rotate * 0.1,
			-rotate * 0.1,
			0,
		];
		return {
			initial: { y: "18vh", opacity: 0, scale: 1 },
			animate: {
				x: ["0vw", "0vw", "0vw", "0vw"],
				y: ["18vh", "0vh", "-104vh", "-120vh"],
				opacity: [0, maxOpacity, maxOpacity, 0],
				rotate: [0, 0, 0, 0],
				scale: [1, 1, 1, 0.94],
			},
			transition: {
				x: { duration, ease: "linear" as const, times: verticalTimes },
				y: { duration, ease: "linear" as const, times: verticalTimes },
				opacity: { duration, ease: "linear" as const, times: verticalTimes },
				rotate: { duration, ease: "linear" as const, times: verticalTimes },
				scale: { duration, ease: "linear" as const, times: verticalTimes },
			},
			child: {
				initial: { x: "0vw", rotate: 0 },
				animate: { x, rotate: childRotate },
				transition: {
					x: { duration, ease: "easeInOut" as const, times: waveTimes },
					rotate: { duration, ease: "easeInOut" as const, times: waveTimes },
				},
			},
		};
	}

	if (reaction.animation === "bounce") {
		const times = [0, 0.15, 0.3, 0.42, 0.54, 0.64, 0.74, 0.82, 0.9, 0.96, 1];
		const segmentEase = bounceEaseSegments(times);
		return {
			initial: { y: "0vh", opacity: 0, scaleX: 0.9, scaleY: 0.9 },
			animate: {
				x: times.map((time) => `${direction * (time * 126)}vw`),
				y: ["0vh", "-42vh", "0vh", "-29vh", "0vh", "-19vh", "0vh", "-11vh", "0vh", "-5vh", "0vh"],
				opacity: sampledOpacity(times, fadeIn, fadeOut, maxOpacity),
				rotate: times.map((time) => direction * time * 540),
				scaleX: [0.94, 1, 1.13, 1, 1.1, 1, 1.07, 1, 1.04, 1, 1],
				scaleY: [0.94, 1, 0.84, 1, 0.88, 1, 0.92, 1, 0.96, 1, 1],
			},
			transition: {
				x: { duration, ease: "linear" as const, times },
				y: { duration, ease: segmentEase, times },
				opacity: { duration, ease: "linear" as const, times },
				rotate: { duration, ease: "linear" as const, times },
				scaleX: { duration, ease: segmentEase, times },
				scaleY: { duration, ease: segmentEase, times },
			},
		};
	}

	if (reaction.animation === "confetti") {
		// Reserve room for each phase between the configurable fades. Native
		// keyframes reject decreasing offsets (e.g. a 55% fade after a 62% phase).
		const driftTime = Math.min(fadeOut - 0.02, Math.max(fadeIn + 0.01, 0.36));
		const settleTime = Math.min(fadeOut - 0.01, Math.max(driftTime + 0.01, 0.62));
		const times = [0, fadeIn, driftTime, settleTime, fadeOut, 1];
		const drift = direction * (amp * 2.4);
		return {
			initial: { x: "0vw", y: "18vh", opacity: 0, rotate: -rotate * 0.4, scale: 0.82 },
			animate: {
				x: [
					"0vw",
					`${drift * 0.2}vw`,
					`${drift * 0.55}vw`,
					`${drift * 0.85}vw`,
					`${drift}vw`,
					`${drift * 1.08}vw`,
				],
				y: ["18vh", "1vh", "-30vh", "-66vh", "-104vh", "-120vh"],
				opacity: [0, maxOpacity, maxOpacity, maxOpacity, maxOpacity, 0],
				rotate: [-rotate * 0.4, rotate * 0.8, -rotate * 0.55, rotate * 0.45, -rotate * 0.2, 0],
				scale: [0.82, 1.04, 1, 1.02, 0.94, 0.82],
			},
			transition: {
				x: { duration, ease: "easeInOut" as const, times },
				y: { duration, ease: "linear" as const, times },
				opacity: { duration, ease: "linear" as const, times },
				rotate: { duration, ease: "easeInOut" as const, times },
				scale: { duration, ease: "easeOut" as const, times },
			},
		};
	}

	if (reaction.animation === "pop") {
		const times = [0, 0.16, 0.34, Math.min(0.68, fadeOut - 0.01), fadeOut, 1];
		return {
			initial: { x: "0vw", y: "6vh", opacity: 0, rotate: 0, scale: 0.35 },
			animate: {
				x: ["0vw", "0vw", `${direction * 1.2}vw`, `${direction * -0.7}vw`, "0vw", "0vw"],
				y: ["6vh", "-4vh", "-7vh", "-9vh", "-18vh", "-24vh"],
				opacity: [0, maxOpacity, maxOpacity, maxOpacity, maxOpacity, 0],
				rotate: [0, rotate * 0.08, -rotate * 0.08, rotate * 0.04, 0, 0],
				scale: [0.35, 1.22, 0.94, 1, 0.96, 0.82],
			},
			transition: {
				x: { duration, ease: "easeInOut" as const, times },
				y: { duration, ease: "easeOut" as const, times },
				opacity: { duration, ease: "linear" as const, times },
				rotate: { duration, ease: "easeInOut" as const, times },
				scale: {
					duration,
					ease: ["backOut", "easeInOut", "easeOut", "linear", "easeIn"],
					times,
				},
			},
		};
	}

	if (reaction.animation === "firework") {
		const times = [0, 0.22, 0.48, Math.min(0.62, fadeOut - 0.01), fadeOut, 1];
		const particleTimes = [0, 0.48, 0.7, 1];
		return {
			initial: { x: "0vw", y: "20vh", opacity: 0, rotate: 0, scale: 0.72 },
			animate: {
				x: [
					"0vw",
					"0vw",
					`${direction * 1.5}vw`,
					`${direction * 1.5}vw`,
					`${direction * 1.5}vw`,
					`${direction * 1.5}vw`,
				],
				y: ["20vh", "-18vh", "-44vh", "-45vh", "-48vh", "-50vh"],
				opacity: [0, maxOpacity, maxOpacity, maxOpacity * 0.2, 0, 0],
				rotate: [0, rotate * 0.08, 0, 0, 0, 0],
				scale: [0.72, 1.03, 1, 0.55, 0.25, 0.2],
			},
			transition: {
				x: { duration, ease: "linear" as const, times },
				y: { duration, ease: ["circOut", "easeOut", "linear", "linear", "linear"], times },
				opacity: { duration, ease: "linear" as const, times },
				rotate: { duration, ease: "easeOut" as const, times },
				scale: { duration, ease: ["backOut", "easeOut", "easeIn", "linear", "linear"], times },
			},
			particles: FIREWORK_PARTICLES.map((particle) => ({
				id: particle.id,
				initial: { x: "0vw", y: "0vh", opacity: 0, scale: 0.25, rotate: 0 },
				animate: {
					x: ["0vw", "0vw", `${particle.x}vw`, `${particle.x * 1.35}vw`],
					y: ["0vh", "0vh", `${particle.y}vh`, `${particle.y * 1.2 + 6}vh`],
					opacity: [0, 0, maxOpacity * 0.62, 0],
					scale: [0.25, 0.25, 0.58, 0.24],
					rotate: [0, 0, particle.rotate, particle.rotate * 1.4],
				},
				transition: {
					x: { duration, ease: "easeOut" as const, times: particleTimes },
					y: { duration, ease: "easeOut" as const, times: particleTimes },
					opacity: { duration, ease: "linear" as const, times: particleTimes },
					scale: { duration, ease: "easeOut" as const, times: particleTimes },
					rotate: { duration, ease: "easeOut" as const, times: particleTimes },
				},
			})),
		};
	}

	const middle = fadeIn + (fadeOut - fadeIn) / 2;
	const straightTimes = [0, fadeIn, middle, fadeOut, 1];
	return {
		initial: { y: "20vh", opacity: 0, scale: 1 },
		animate: {
			x: ["0vw", "0vw", "0vw", "0vw", "0vw"],
			y: ["20vh", "0vh", "-50vh", "-96vh", "-120vh"],
			opacity: [0, maxOpacity, maxOpacity, maxOpacity, 0],
			rotate: [0, 0, 0, 0, 0],
			scale: [1, 1, 1, 1, 1],
		},
		transition: {
			x: { duration, ease: "linear" as const, times: straightTimes },
			y: { duration, ease: "linear" as const, times: straightTimes },
			opacity: { duration, ease: "linear" as const, times: straightTimes },
			rotate: { duration, ease: "linear" as const, times: straightTimes },
			scale: { duration, ease: "linear" as const, times: straightTimes },
		},
	};
}
