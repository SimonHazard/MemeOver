import memoGhost from "@/windows/settings/assets/memo-demo-ghost.svg";
import memoSound from "@/windows/settings/assets/memo-demo-sound.svg";

export const PLAY_OVERLAY_SAMPLE = "play-overlay-sample";

export const OVERLAY_SAMPLES = [
	{ id: "ghost", image: memoGhost },
	{ id: "headphones", image: memoSound },
] as const;
