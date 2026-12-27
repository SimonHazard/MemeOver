import type { Person } from "@memeover/shared";
import type { HistoryItem } from "../../../src/shared/history";

// Synthetic names for the dashboard layout and text-direction fixtures.
export const demoServerName = "Serveur démo";
export const longServerName = "ServeurDeDémonstrationPourUneCommunautéFrancophoneDeJeuxCoopératifs";
export const longAuthorName = "👩🏽‍💻 Utilisatrice-Démo Żółć de la Communauté de Démonstration";
export const rtlAuthorName = "اسم مستخدم تجريبي طويل — مجموعة الألعاب التعاونية في الخادم التجريبي";

function item(id: string, author: string): HistoryItem {
	const time = Date.UTC(2026, 11, 3, 15, 35);
	return {
		type: "MEDIA",
		media_type: "video",
		media_url: "https://example.test/clip.mp4",
		guild_id: "111111111111111111",
		channel_id: "123456789012345678",
		message_id: id,
		queueId: id,
		author_id: id,
		author_username: author,
		author_avatar_url: "",
		timestamp: time,
		recordedAt: time,
	};
}

function person(id: string, name: string): Person {
	return { id, name, avatar_url: "" };
}

export const dashboardData = {
	demo: {
		server: demoServerName,
		count: 5,
		history: [item("demo", "Compte démo")],
		people: [
			person("alex", "Alex"),
			person("noor", "Noor"),
			person("self", "Compte démo"),
			person("sam", "Sam"),
		],
		guests: 1,
	},
	worst: {
		server: longServerName,
		count: 1284,
		history: [item("long", longAuthorName), item("rtl", rtlAuthorName), item("cjk", "示例用户")],
		people: [
			person("self", longServerName),
			person("long", longAuthorName),
			person("rtl", rtlAuthorName),
			...Array.from({ length: 97 }, (_, index) => person(`p${index}`, `示例用户 ${index}`)),
		],
		guests: 1183,
	},
	empty: {
		server: undefined,
		count: 0,
		history: [],
		people: [person("self", "Compte démo")],
		guests: 0,
	},
};
