export interface VisitorDevice {
	userAgent: string;
	/** From `navigator.userAgentData`, where the browser has it. */
	platform?: string;
	maxTouchPoints: number;
}

/** The desktop system to highlight; phones and tablets get no recommendation. */
export function visitorPlatform(device: VisitorDevice): "windows" | "macos" | "linux" | null {
	const agent = device.userAgent.toLowerCase();
	if (/android|iphone|ipad|ipod/.test(agent)) return null;
	// Safari on an iPad introduces itself as a Mac, but no Mac has a touch screen.
	if (agent.includes("macintosh") && device.maxTouchPoints > 1) return null;
	const platform = (device.platform || agent).toLowerCase();
	if (platform.includes("win")) return "windows";
	if (platform.includes("mac")) return "macos";
	return platform.includes("linux") ? "linux" : null;
}
