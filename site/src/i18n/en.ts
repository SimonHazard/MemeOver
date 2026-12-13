export const en = {
	meta: {
		title: "MemeOver — Free Discord Meme Overlay & LiveChat (Desktop & OBS)",
		description:
			"MemeOver is a free, open-source Discord meme overlay and LiveChat. Show your friends’ GIFs, videos, sounds and reactions on desktop or OBS.",
		imageAlt: "Memo beside the MemeOver logo with a violet shadow on a yellow background.",
	},
	nav: {
		howItWorks: "How it works",
		useCases: "Use cases",
		features: "Features",
		download: "Download",
		github: "GitHub",
	},
	hero: {
		title: "MemeOver",
		heading: "MemeOver — Free Discord meme overlay and LiveChat",
		description: "Send memes to your friends’ screens, live from Discord.",
		cta_download: "Download the app",
		cta_invite: "Add the bot to Discord",
		platforms: "Free on Windows, macOS and Linux.",
	},
	preview: {
		title: "Overlay preview",
		image: "Send Memo",
		imageDescription: "Memo dressed as a ghost",
		caption: "Boo!",
		message: "Message",
		reaction: "Reaction",
		example: "Perfect timing!",
		eyes: "A pair of eyes looking sideways",
	},
	howItWorks: {
		title: "How it works",
		steps: [
			{
				icon: "bot",
				title: "Install the bot",
				description:
					"A server admin adds the MemeOver bot to their Discord server and runs /memeover setup once to register it.",
			},
			{
				icon: "download",
				title: "Get the app",
				description:
					"Each friend installs the app, then picks their server through the official bot’s Discord sign-in or pastes a setup code.",
			},
			{
				icon: "send",
				title: "Send media",
				description:
					"Drop an image, GIF, video, audio clip, reaction or message in a channel the bot watches.",
			},
			{
				icon: "sparkles",
				title: "Watch it land",
				description:
					"Everyone sees it appear on screen with timing, placement and replay controls.",
			},
		],
	},
	useCases: {
		title: "One Discord channel, many screens",
		description:
			"Each friend chooses where media appears on their desktop, how long it stays and how loud it plays.",
		items: [
			{
				icon: "gamepad",
				title: "Game nights",
				description:
					"Drop reactions, GIFs and quick messages onto the match without asking everyone to alt-tab.",
			},
			{
				icon: "party",
				title: "Watch parties",
				description: "Let friends share images, sounds and comments live while you watch together.",
			},
			{
				icon: "broadcast",
				title: "Streaming with OBS",
				description:
					"Add MemeOver’s browser source to an OBS scene. Choose Stream only to show Discord media to viewers while keeping your desktop clear.",
			},
		],
	},
	features: {
		title: "Features",
		items: [
			{
				icon: "zap",
				title: "One-paste setup",
				description:
					"Managers run /memeover setup, everyone else runs /memeover token, then each person pastes the setup code into the app.",
			},
			{
				icon: "image",
				title: "Images, GIFs & stickers",
				description:
					"Discord stickers and GIFs, including video-backed gifv, land alongside images, video and audio.",
			},
			{
				icon: "message",
				title: "Anonymous memes",
				description: "Use /memeover secret to send a meme without displaying your author badge.",
			},
			{
				icon: "message",
				title: "Text & reactions",
				description: "Short messages and floating reactions keep the conversation on screen.",
			},
			{
				icon: "sliders",
				title: "Placement that fits",
				description: "Choose position, size, opacity, duration and sound for your screen.",
			},
			{
				icon: "layers",
				title: "Reusable profiles",
				description: "Save and share overlay styles without sharing connection credentials.",
			},
			{
				icon: "monitor",
				title: "Tray & multi-screen",
				description: "Start in the tray on login and choose the display for your overlay.",
			},
			{
				icon: "history",
				title: "History & replay",
				description:
					"Find the last 50 displayed items and replay them while their media is available.",
			},
			{
				icon: "layers",
				title: "Your own bot",
				description:
					"The in-app Server tab helps you install, configure and run your bot instance.",
			},
			{
				icon: "refresh",
				title: "Automatic updates",
				description:
					"Windows, macOS and AppImage builds update themselves; .deb and .rpm packages are updated by downloading the new release.",
			},
		],
	},
	download: {
		title: "Download",
		description:
			"MemeOver is set up in two steps: the bot is added to the Discord server once, then each participant installs the desktop app.",
		botStepTitle: "Add the bot to your server",
		botStepDescription:
			"Done once by a member with the Manage Server permission, who then runs /memeover setup.",
		botStepCta: "Add the bot to Discord",
		commandsLink: "See all commands",
		appStepTitle: "Install the app",
		appStepDescription:
			"With the official bot, sign in with Discord in the app and select your server. For a self-hosted bot, paste the code from /memeover token.",
		detected: "Your system",
		otherFormats: "Other formats:",
		windows: "Windows",
		windowsFormats: ".exe / .msi",
		macos: "macOS",
		macosFormats: ".dmg",
		linux: "Linux",
		linuxFormats: ".AppImage / .deb / .rpm",
		allReleases: "All releases →",
	},
	faq: {
		kicker: "Questions",
		title: "MemeOver FAQ",
		items: [
			{
				question: "What is MemeOver?",
				answer:
					"MemeOver is a free, open-source meme overlay that sends images, GIFs, videos, audio clips, reactions and short text from a Discord channel to connected desktop screens.",
			},
			{
				question: "Is MemeOver inspired by Cacabox's LiveChat?",
				answer:
					"Yes, MemeOver is an independent project inspired by their LiveChat. The original LiveChat ran through OBS and was built for streamers; MemeOver is a standalone app, so no stream is needed: the overlay appears directly on each participant's screen.",
			},
			{
				question: "Do all friends need the desktop app?",
				answer:
					"Yes. Each friend who wants to see media on their screen installs the desktop app, while the shared Discord server uses the MemeOver bot to receive media.",
			},
			{
				question: "Can I control where media appears?",
				answer:
					"Yes. MemeOver includes placement, size, opacity, duration, sound, profiles, history and replay controls so each person can tune the overlay for their own setup.",
			},
			{
				question: "Can I host the bot myself?",
				answer:
					"Yes. Use the desktop app’s Server tab to install and run your own instance, or follow the Docker section of the Run your own bot page.",
			},
			{
				question: "Can I send a meme anonymously?",
				answer:
					"Use /memeover secret. The overlay hides the author badge; this is not anonymity from Discord or the bot operator.",
			},
			{
				question: "Who can see the connection token?",
				answer:
					"Each server has one shared token. Any member can display it with /memeover token to connect their app. If it leaks, a member with Manage Server runs /memeover rotate: every connected overlay is logged out and needs the new setup code.",
			},
			{
				question: "My system warns me when installing MemeOver. Is that normal?",
				answer:
					"Yes. The installers are not signed with an Apple or Microsoft certificate yet, so macOS Gatekeeper and Windows SmartScreen show a warning on first launch. On macOS, try opening the app first, then go to System Settings → Privacy & Security → Open Anyway; on Windows, choose More info, then Run anyway. The updater verifies every update with MemeOver's own signing key.",
			},
			{
				question: "The overlay does not appear over my game.",
				answer:
					"Some games in exclusive full-screen mode block every overlay. Switch the game to windowed full-screen or borderless mode.",
			},
			{
				question: "Which links can I post?",
				answer:
					"In watched channels, MemeOver supports files uploaded to Discord, Discord stickers, media previews embedded by Discord (including Tenor), and direct media links from Discord's CDN, Tenor, Giphy, KLIPY and Imgur. The url option of /memeover secret requires a direct link to a media file (for example .gif, .png, .jpg, .webp, .mp4, .webm, .mp3, .ogg), not a page link.",
			},
			{
				question: "Are there limits?",
				answer:
					"Captions and text are cut at 140 characters. At most 10 reactions per second per server reach the overlays. The hosted bot unregisters a server only when no overlay is connected and either there has been no overlay activity for 48 hours, or the configuration is at least 48 hours old and at most one app installation has ever connected. Run /memeover setup again to reconfigure it.",
			},
			{
				question: "Is MemeOver built with AI?",
				answer:
					"Partly. The project started in June 2024 without AI and went through many different approaches: a Go bot, an Electron overlay later replaced by Tauri, then a bot rewritten in TypeScript with Bun. The product already existed when I started using AI. It simply helped me add new features and consolidate the product.",
			},
		],
	},
	openSource: {
		title: "From Cacabox’s LiveChat to MemeOver",
		description:
			"Cacabox’s LiveChat inspired me to build MemeOver a few years ago. I started it to have fun with my friends. I wanted to give the project a fresh start by making it easier to install and use, so I could share some of the fun I’ve had building it and using it every day.",
		livechatLink: "Explore Discord LiveChat with MemeOver →",
		viewOnGithub: "View on GitHub",
		joinDiscord: "Join the Discord",
		reportBug: "Report a bug",
		supportOnKofi: "Support on Ko-fi",
		contribute:
			"The app and bot are open source under the MIT license. Explore the code on GitHub or meet other MemeOver users on Discord.",
	},
	footer: {
		community: "Discord",
		madeWith: "Made with ❤️ by",
		author: "Simon Hazard",
		license: "MIT License",
		legal: "Terms & privacy",
	},
	commands: {
		title: "Discord commands",
		description:
			"Configure your server and send memes from Discord. Server management commands require Manage Server.",
		commandLabel: "Command",
		accessLabel: "Who can use it",
		descriptionLabel: "What it does",
		items: [
			{
				name: "/memeover setup",
				description: "Register the server; omit the channel to watch all channels.",
				access: "Manage Server",
			},
			{
				name: "/memeover token",
				description: "Show credentials and a setup code privately.",
				access: "Everyone",
			},
			{
				name: "/memeover rotate",
				description: "Confirm and regenerate the connection token.",
				access: "Manage Server",
			},
			{
				name: "/memeover remove",
				description: "Confirm and unregister the server.",
				access: "Manage Server",
			},
			{
				name: "/memeover bots",
				description: "Allow or mute messages and reactions from bots and apps.",
				access: "Manage Server",
			},
			{
				name: "/memeover secret",
				description: "Send media anonymously to connected overlays.",
				access: "Everyone",
			},
			{
				name: "/memeover status",
				description: "Show configuration, watched channels and connected overlays.",
				access: "Manage Server",
			},
			{
				name: "/memeover pause",
				description: "Pause broadcasts.",
				access: "Manage Server",
			},
			{
				name: "/memeover resume",
				description: "Resume broadcasts.",
				access: "Manage Server",
			},
			{
				name: "/memeover help",
				description: "List available commands.",
				access: "Everyone",
			},
		],
	},
	selfHost: {
		title: "Run your own bot",
		description: "Choose the in-app assistant or run the repository with Docker.",
		appTitle: "From the desktop app",
		appSteps: [
			"Open the Server tab and choose an installation folder.",
			"Install the bot and Bun if needed.",
			"Create a Discord application, paste its application ID and bot token, and enable Message Content Intent in the Developer Portal.",
			"Invite the bot, save the configuration, start it and check its status.",
			"Run /memeover setup in Discord and use the setup code to connect your friends.",
		],
		dockerTitle: "With Docker",
		dockerNote:
			"Clone the repository. Copy bot/.env.example to .env at the repository root, fill in DISCORD_TOKEN and DISCORD_CLIENT_ID, and enable Message Content Intent. Configure PUBLIC_WS_URL with an address your friends can reach. Keep tokens private.",
		guideLabel: "Full setup guide",
	},
	changelog: {
		title: "Changelog",
		description:
			"Release history from the project repository. Release entries are maintained in English.",
	},
	livechatDiscord: {
		navLabel: "Discord LiveChat",
		metaTitle: "Discord LiveChat for Friends (No OBS Needed) & OBS — MemeOver",
		metaDescription:
			"Turn a Discord channel into a live overlay for friends. MemeOver is a free, open-source Discord LiveChat that works on desktop without OBS, and in OBS.",
		breadcrumbHome: "MemeOver",
		kicker: "Free & open-source overlay",
		title: "A Discord LiveChat for friends, on desktop or OBS",
		intro:
			"Drop images, GIFs, videos, sounds, short messages or reactions in a Discord channel and watch them appear live on screen. Inspired by the LiveChat format popularized in France by Cacabox, MemeOver is a free, open-source app built to work directly on each friend’s desktop without OBS or a livestream — while also offering an OBS browser source.",
		disclaimer:
			"MemeOver is an independent, open-source project by Simon Hazard and is not affiliated with any streamer collective.",
		ctaDownload: "Download MemeOver",
		ctaInvite: "Add the bot to Discord",
		modesTitle: "Desktop first, OBS ready",
		modes: [
			{
				title: "With friends, no OBS needed",
				description:
					"Each friend installs the desktop app on Windows, macOS or Linux. Images, GIFs, videos, sounds, text and reactions from Discord appear directly on screen during game nights or watch parties.",
			},
			{
				title: "On stream, with OBS",
				description:
					"Enable MemeOver’s local browser source and add it to your OBS scene. Switch to Stream only to show Discord media to viewers while keeping your own desktop clear.",
			},
		],
		setupTitle: "Set up your Discord LiveChat in 3 steps",
		setupSteps: [
			{
				title: "Add the Discord bot",
				description:
					"Invite the official MemeOver bot to your server and run /memeover setup once (optionally targeting a single channel).",
			},
			{
				title: "Install the app on each computer",
				description:
					"Each friend installs MemeOver on Windows, macOS or Linux and connects via Discord sign-in or /memeover token.",
			},
			{
				title: "Send memes on desktop or OBS",
				description:
					"Post an image, GIF, video, sound, message or reaction in Discord — everyone sees it live on screen, or inside your OBS scene.",
			},
		],
		relatedTitle: "Go further",
		commandsLink: "See all Discord commands",
		selfHostLink: "Run your own bot",
		faqLink: "Read the full FAQ",
		homeLink: "Back to MemeOver overview",
	},
	menu: {
		skip: "Skip to content",
		theme: "Dark mode",
		language: "Switch to French",
		toggle: "Toggle menu",
		label: "Main navigation",
		footerLabel: "Footer navigation",
	},
	notFound: {
		title: "404",
		description: "This page doesn't exist. It probably wandered off to find some memes.",
		backHome: "Back to home",
	},
} as const;

// DeepString<T> : remplace tous les types littéraux string par string.
// Nécessaire pour que fr.ts puisse satisfaire le type sans reproduire
// les valeurs anglaises exactes (ce que as const forcerait sinon).
type DeepString<T> = T extends string
	? string
	: T extends ReadonlyArray<infer U>
		? ReadonlyArray<DeepString<U>>
		: T extends object
			? { [K in keyof T]: DeepString<T[K]> }
			: T;

export type Translations = DeepString<typeof en>;
