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
		fire: "A flame",
		skull: "A skull",
		partyPopper: "A party popper",
	},
	howItWorks: {
		title: "How it works",
		steps: [
			{
				title: "Add the bot",
				description:
					"Someone with the Manage Server permission adds MemeOver to Discord and runs /memeover setup.",
			},
			{
				title: "Connect the app",
				description:
					"Install MemeOver on your computer. With the official bot, sign in with Discord and pick your server. You can also paste a setup code.",
			},
			{
				title: "Send a GIF",
				description:
					"Post a GIF in a channel the bot watches. Friends connected to that server through MemeOver see it on their screens.",
			},
		],
	},
	useCases: {
		title: "One Discord channel, many screens",
		description:
			"You see a GIF front and center. Your friend sees it tucked away in a corner. Each of you sets up your own overlay.",
		items: [
			{
				title: "In game",
				description:
					"A friend reacts to your Discord message. Their emoji floats across your screen mid-match.",
			},
			{
				title: "Movie night",
				description:
					"Watching a film together? Turn down the clips your friends send so you can hear the dialogue.",
			},
			{
				title: "In OBS",
				description:
					"Add MemeOver’s browser source to your scene. Choose “Stream only” to show memes to viewers while keeping them off your desktop.",
			},
		],
	},
	features: {
		title: "Features",
		items: [
			{
				title: "Setup codes",
				description:
					"Run /memeover token in Discord and paste the code into the app. The code from /memeover setup works too.",
			},
			{
				title: "Discord media",
				description: "The bot forwards images, GIFs, stickers, videos and audio files.",
			},
			{
				title: "Anonymous memes",
				description: "Send a meme with /memeover secret to hide your name on screen.",
			},
			{
				title: "Messages and reactions",
				description: "Short messages appear on the overlay. Reactions float over the media.",
			},
			{
				title: "Display settings",
				description:
					"Set the position, size, opacity, duration and volume of media on your screen.",
			},
			{
				title: "Profiles",
				description: "Share your display settings without sending anyone your login details.",
			},
			{
				title: "Monitor selection",
				description: "Pick a screen for the overlay and start the app in the system tray at login.",
			},
			{
				title: "Desktop history",
				description:
					"Find the last 50 items shown on your desktop and replay media that’s still available.",
			},
			{
				title: "Self-hosted bot",
				description: "Install, configure and run your bot from the Dedicated server tab.",
			},
			{
				title: "Updates",
				description:
					"Windows, macOS and AppImage builds update automatically. For .deb and .rpm packages, download the new release.",
			},
		],
	},
	download: {
		title: "Download",
		description: "Already have the bot on your server? Skip ahead to the desktop app.",
		botStepTitle: "Add the bot to your server",
		botStepDescription:
			"If you have the Manage Server permission, add the bot and run /memeover setup in Discord.",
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
					"Captions and text are cut at 140 characters. At most 10 reactions per second per server reach the overlays. The hosted bot unregisters a server only when no overlay is connected and there has been no overlay activity for 48 hours. Run /memeover setup again to reconfigure it.",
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
		app: "App",
		guides: "Guides",
		communityTitle: "Community",
		invite: "Add the Discord bot",
		host: "Host the bot",
		community: "Discord",
		madeWith: "Made with ❤️ by",
		author: "Simon Hazard",
		license: "MIT License",
		legal: "Terms & privacy",
	},
	commands: {
		title: "Discord commands",
		description:
			"Type /memeover in Discord. If your server is already set up, use /memeover token to connect the app.",
		commandLabel: "Command",
		accessLabel: "Who can use it",
		descriptionLabel: "What it does",
		items: [
			{
				name: "/memeover setup",
				description:
					"Register the server. Pick one channel or leave it blank to watch all channels.",
				access: "Manage Server",
			},
			{
				name: "/memeover token",
				description:
					"Show your credentials and the code to paste into the app. Only you can see the reply.",
				access: "Everyone",
			},
			{
				name: "/memeover rotate",
				description: "Replace the token after confirmation. Old setup codes will stop working.",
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
				description: "Show media on connected overlays without displaying your name.",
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
				name: "/memeover skip",
				description: "Ask connected overlays to skip the current media (MemeOver 1.19+).",
				access: "Everyone",
			},
			{
				name: "/memeover invite",
				description: "Post a card to add MemeOver to another server or get the app.",
				access: "Everyone",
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
		description:
			"Use the Dedicated server tab to run the bot on your computer. You can also use Docker to host it on another machine.",
		appTitle: "From the desktop app",
		appSteps: [
			"Open Dedicated server, then the Discord Developer Portal. Create an application and enable Message Content Intent under Bot.",
			"Enter the application ID and bot token in MemeOver. Invite the bot to your Discord server.",
			"Choose an installation folder and an address your friends can reach. Install Bun if needed, then install the server.",
			"Start the server. Once it’s running, use /memeover setup in Discord.",
			"Paste the code into MemeOver. Send your friends the sharing code privately.",
		],
		dockerTitle: "With Docker",
		dockerNote:
			"Clone the repository and copy bot/.env.example to .env at the root. Set DISCORD_TOKEN and DISCORD_CLIENT_ID. Set PUBLIC_WS_URL to an address your friends can reach. Enable Message Content Intent in Discord. Keep your tokens private.",
		guideLabel: "Full setup guide",
	},
	changelog: {
		title: "Changelog",
		description: "Changes to the desktop app, website and Discord bot.",
	},
	livechatDiscord: {
		navLabel: "Discord LiveChat",
		metaTitle: "Discord LiveChat for Friends (No OBS Needed) & OBS — MemeOver",
		metaDescription:
			"Turn a Discord channel into a live overlay for friends. MemeOver is a free, open-source Discord LiveChat that works on desktop without OBS, and in OBS.",
		breadcrumbHome: "MemeOver",
		title: "Discord LiveChat on your screen",
		intro:
			"A friend posts a GIF on Discord and it appears over your game. Try it with Memo, a message or a reaction.",
		disclaimer:
			"Simon Hazard built MemeOver, inspired by the LiveChat format Cacabox popularized in France. The free, open-source project is independent of any streaming collective.",
		ctaDownload: "Download MemeOver",
		ctaInvite: "Add the bot to Discord",
		modesTitle: "Who sees the memes?",
		modes: [
			{
				title: "On desktop",
				description:
					"Friends connected through MemeOver see messages on their own screens and control the volume of videos and sounds. No OBS setup required.",
			},
			{
				title: "In OBS",
				description:
					"Enable the browser source in the Stream tab. Paste its link into your OBS scene. Choose “Stream only” to show memes to viewers and keep them off your desktop.",
			},
		],
		setupTitle: "Connect a Discord channel",
		setupSteps: [
			{
				title: "Invite the bot",
				description:
					"Add the official bot and run /memeover setup. Pick a channel or leave the field blank to watch all channels.",
			},
			{
				title: "Pick your server",
				description:
					"Each friend installs MemeOver on Windows, macOS or Linux and signs in with Discord or pastes the code from /memeover token.",
			},
			{
				title: "Test the channel",
				description:
					"Post an image in the channel. Look for it on your desktop or in your OBS scene preview.",
			},
		],
		relatedTitle: "MemeOver guides",
		commandsLink: "Discord commands",
		selfHostLink: "Run your own bot",
		faqLink: "FAQ",
		breadcrumbLabel: "Breadcrumb",
	},
	menu: {
		skip: "Skip to content",
		theme: "Dark mode",
		language: "Switch to French",
		toggle: "Toggle menu",
		label: "Main navigation",
		footerLabel: "Footer navigation",
	},
	invite: {
		title: "Add MemeOver to your server",
		description:
			"Post a meme on Discord and it pops up on your friends’ screens, even in the middle of a game. Free for Windows, macOS and Linux.",
		redirecting: "Discord is about to open. If nothing happens, use the button.",
		cta: "Add to Discord",
		download: "Get the app",
	},
	notFound: {
		title: "404",
		description: "Memo couldn’t find this page.",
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
