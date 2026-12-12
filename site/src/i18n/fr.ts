import type { Translations } from "./en";

export const fr: Translations = {
	meta: {
		title: "MemeOver — Overlay et LiveChat Discord gratuit (bureau & OBS)",
		description:
			"MemeOver, l’overlay et LiveChat Discord gratuit et open source. Affichez les mèmes, GIFs, sons et réactions de vos amis sur votre bureau ou dans OBS.",
		imageAlt: "Memo à côté du logo MemeOver avec une ombre violette sur fond jaune.",
	},
	nav: {
		howItWorks: "Comment ça marche",
		useCases: "Usages",
		features: "Fonctionnalités",
		download: "Télécharger",
		github: "GitHub",
	},
	hero: {
		title: "MemeOver",
		heading: "MemeOver — Overlay et LiveChat Discord gratuit",
		description: "Envoyez des mèmes sur l’écran de vos amis, en direct depuis Discord.",
		cta_download: "Télécharger l’app",
		cta_invite: "Ajouter le bot à Discord",
		platforms: "Gratuit sur Windows, macOS et Linux.",
	},
	preview: {
		title: "Aperçu de l’overlay",
		image: "Envoyer Memo",
		imageDescription: "Memo déguisé en fantôme",
		caption: "Bouh !",
		message: "Message",
		reaction: "Réaction",
		example: "Quel timing !",
		eyes: "Deux yeux qui regardent de côté",
	},
	howItWorks: {
		title: "Comment ça marche",
		steps: [
			{
				icon: "bot",
				title: "Installez le bot",
				description:
					"Un administrateur ajoute le bot MemeOver au serveur Discord et lance une fois /memeover setup pour l’enregistrer.",
			},
			{
				icon: "download",
				title: "Téléchargez l'app",
				description:
					"Chaque ami installe l’app, puis choisit son serveur via la connexion Discord du bot officiel ou colle son code de configuration.",
			},
			{
				icon: "send",
				title: "Envoyez un média",
				description:
					"Envoyez une image, un GIF, une vidéo, un son, une réaction ou un message dans un salon surveillé par le bot.",
			},
			{
				icon: "sparkles",
				title: "Regardez l'effet",
				description:
					"Tout le monde le voit apparaître à l'écran, avec contrôle du timing, du placement et du replay.",
			},
		],
	},
	useCases: {
		title: "Un salon Discord, plusieurs écrans",
		description:
			"Chaque ami choisit où les médias apparaissent sur son bureau, combien de temps ils restent et à quel volume ils sont lus.",
		items: [
			{
				icon: "gamepad",
				title: "Soirées jeu",
				description:
					"Envoyez réactions, GIFs et messages courts pendant la partie sans demander à tout le monde d'alt-tab.",
			},
			{
				icon: "party",
				title: "Watch parties",
				description:
					"Laissez vos amis envoyer des images, des sons et des commentaires en direct pendant que vous regardez ensemble.",
			},
			{
				icon: "broadcast",
				title: "En stream avec OBS",
				description:
					"Ajoutez la source navigateur de MemeOver à votre scène OBS. Le mode « Stream uniquement » réserve les médias Discord à vos spectateurs.",
			},
		],
	},
	features: {
		title: "Fonctionnalités",
		items: [
			{
				icon: "zap",
				title: "Un code à coller",
				description:
					"Les gestionnaires lancent /memeover setup, les autres membres lancent /memeover token, puis chacun colle le code de configuration dans l’application.",
			},
			{
				icon: "image",
				title: "Images, GIFs et stickers",
				description:
					"Les stickers Discord et GIFs, y compris les gifv vidéo, rejoignent images, vidéos et audios.",
			},
			{
				icon: "message",
				title: "Mèmes anonymes",
				description:
					"Utilisez /memeover secret pour envoyer un mème sans afficher votre badge auteur.",
			},
			{
				icon: "message",
				title: "Textes et réactions",
				description:
					"Les messages courts et réactions flottantes gardent la conversation à l’écran.",
			},
			{
				icon: "sliders",
				title: "Un placement adapté",
				description: "Choisissez position, taille, opacité, durée et son pour votre écran.",
			},
			{
				icon: "layers",
				title: "Profils réutilisables",
				description:
					"Enregistrez et partagez vos styles d’overlay sans partager les identifiants de connexion.",
			},
			{
				icon: "monitor",
				title: "Tray et multi-écrans",
				description:
					"Démarrez dans la zone de notification et choisissez l’écran de votre overlay.",
			},
			{
				icon: "history",
				title: "Historique et replay",
				description:
					"Retrouvez les 50 derniers éléments affichés et rejouez les médias encore disponibles.",
			},
			{
				icon: "layers",
				title: "Votre propre bot",
				description:
					"L’onglet Serveur de l’application aide à installer, configurer et lancer votre instance de bot.",
			},
			{
				icon: "refresh",
				title: "Mises à jour automatiques",
				description:
					"Les versions Windows, macOS et AppImage se mettent à jour automatiquement ; pour les paquets .deb et .rpm, téléchargez la nouvelle version.",
			},
		],
	},
	download: {
		title: "Télécharger",
		description:
			"MemeOver s'installe en deux étapes : le bot est ajouté une fois au serveur Discord, puis chaque participant installe l'application desktop.",
		botStepTitle: "Ajouter le bot au serveur",
		botStepDescription:
			"À faire une seule fois par un membre ayant la permission Gérer le serveur, qui lance ensuite /memeover setup.",
		botStepCta: "Ajouter le bot à Discord",
		commandsLink: "Voir toutes les commandes",
		appStepTitle: "Installer l'application",
		appStepDescription:
			"Avec le bot officiel, choisissez « Avec Discord » dans l’app et connectez votre serveur. Pour un bot auto-hébergé, collez le code obtenu avec /memeover token.",
		detected: "Votre système",
		otherFormats: "Autres formats :",
		windows: "Windows",
		windowsFormats: ".exe / .msi",
		macos: "macOS",
		macosFormats: ".dmg",
		linux: "Linux",
		linuxFormats: ".AppImage / .deb / .rpm",
		allReleases: "Toutes les versions →",
	},
	faq: {
		kicker: "Questions",
		title: "FAQ MemeOver",
		items: [
			{
				question: "C'est quoi MemeOver ?",
				answer:
					"MemeOver est un overlay Discord open source qui envoie images, GIFs, vidéos, sons, réactions et textes courts depuis un salon Discord vers les écrans desktop connectés.",
			},
			{
				question: "MemeOver est-il inspiré du LiveChat de la Cacabox ?",
				answer:
					"Oui, MemeOver est un projet indépendant inspiré de leur LiveChat. Le LiveChat d'origine fonctionnait avec OBS et s'adressait aux streamers ; MemeOver est une application autonome : pas besoin de streamer, l'overlay s'affiche directement sur l'écran de chaque participant.",
			},
			{
				question: "Est-ce que chaque ami doit installer l'app desktop ?",
				answer:
					"Oui. Chaque ami qui veut voir les médias sur son écran installe l'app desktop, tandis que le serveur Discord partagé utilise le bot MemeOver pour recevoir les médias.",
			},
			{
				question: "Est-ce que je peux contrôler où les médias apparaissent ?",
				answer:
					"Oui. MemeOver propose placement, taille, opacité, durée, son, profils, historique et replay pour adapter l'overlay à chaque configuration.",
			},
			{
				question: "Puis-je héberger le bot moi-même ?",
				answer:
					"Oui. Utilisez l’onglet Serveur de l’application pour installer et lancer votre instance, ou suivez la section Docker de la page Héberger votre propre bot.",
			},
			{
				question: "Puis-je envoyer un mème anonymement ?",
				answer:
					"Utilisez /memeover secret. L’overlay masque le badge auteur ; cela ne garantit pas l’anonymat auprès de Discord ou de l’opérateur du bot.",
			},
			{
				question: "Qui peut voir le token de connexion ?",
				answer:
					"Chaque serveur possède un seul token partagé. N'importe quel membre peut l'afficher avec /memeover token pour connecter son application. En cas de fuite, un membre ayant Gérer le serveur lance /memeover rotate : tous les overlays connectés sont déconnectés et doivent coller le nouveau code de configuration.",
			},
			{
				question:
					"Mon système affiche un avertissement à l’installation de MemeOver. Est-ce normal ?",
				answer:
					"Oui. Les installateurs ne sont pas encore signés avec un certificat Apple ou Microsoft : macOS Gatekeeper et Windows SmartScreen affichent donc un avertissement au premier lancement. Sur macOS, essayez d’abord d’ouvrir l’application, puis allez dans Réglages système → Confidentialité et sécurité → Ouvrir quand même ; sur Windows, choisissez Informations complémentaires, puis Exécuter quand même. Le système de mise à jour vérifie chaque version avec la clé de signature de MemeOver.",
			},
			{
				question: "L’overlay n’apparaît pas au-dessus de mon jeu.",
				answer:
					"Certains jeux en plein écran exclusif bloquent tous les overlays. Passez le jeu en mode plein écran fenêtré ou sans bordure.",
			},
			{
				question: "Quels liens puis-je publier ?",
				answer:
					"Dans les salons surveillés, MemeOver prend en charge les fichiers envoyés sur Discord, les stickers Discord, les aperçus de médias intégrés par Discord (dont Tenor) et les liens directs vers des médias du CDN Discord, de Tenor, Giphy, KLIPY et Imgur. L’option url de /memeover secret exige un lien direct vers un fichier média (par exemple .gif, .png, .jpg, .webp, .mp4, .webm, .mp3, .ogg), pas vers une page.",
			},
			{
				question: "Y a-t-il des limites ?",
				answer:
					"Les légendes et les textes sont limités à 140 caractères. Au maximum 10 réactions par seconde et par serveur atteignent les overlays. Le bot hébergé désinscrit un serveur uniquement si aucun overlay n’est connecté et si, soit aucune activité d’overlay n’a eu lieu depuis 48 heures, soit la configuration a au moins 48 heures et au plus une installation de l’application s’est connectée depuis sa création. Relancez /memeover setup pour le reconfigurer.",
			},
			{
				question: "MemeOver est-il développé avec l'IA ?",
				answer:
					"En partie. Le projet a démarré en juin 2024, sans IA, et il est passé par beaucoup de solutions différentes : un bot en Go, un overlay en Electron puis en Tauri, et enfin un bot réécrit en TypeScript avec Bun. Le produit existait déjà quand j'ai commencé à utiliser l'IA. Elle m'a simplement permis d'ajouter de nouvelles fonctionnalités et de consolider le produit.",
			},
		],
	},
	openSource: {
		title: "Du LiveChat de la Cacabox à MemeOver",
		description:
			"Le LiveChat de la Cacabox m’a inspiré MemeOver il y a quelques années. Au départ, j’ai créé l’app pour m’amuser avec mes amis. J’ai eu envie de lui donner un nouvel élan en la rendant plus simple à installer et à utiliser, pour partager avec vous le plaisir que je prends à la développer et à m’en servir au quotidien.",
		livechatLink: "Découvrir le LiveChat Discord avec MemeOver →",
		viewOnGithub: "Voir sur GitHub",
		joinDiscord: "Rejoignez le Discord",
		reportBug: "Signaler un bug",
		supportOnKofi: "Soutenir sur Ko-fi",
		contribute:
			"Le code de l’application et du bot est ouvert sous licence MIT. Retrouvez le projet sur GitHub ou passez sur Discord pour échanger avec la communauté.",
	},
	footer: {
		community: "Discord",
		madeWith: "Fait avec ❤️ par",
		author: "Simon Hazard",
		license: "Licence MIT",
		legal: "Conditions & confidentialité",
	},
	commands: {
		title: "Commandes Discord",
		description:
			"Configurez votre serveur et envoyez des mèmes depuis Discord. Les commandes de gestion nécessitent Gérer le serveur.",
		commandLabel: "Commande",
		accessLabel: "Accès",
		descriptionLabel: "Action",
		items: [
			{
				name: "/memeover setup",
				description: "Enregistre le serveur ; sans salon, tous les salons sont surveillés.",
				access: "Gérer le serveur",
			},
			{
				name: "/memeover token",
				description: "Affiche les identifiants et le code de configuration en privé.",
				access: "Tous",
			},
			{
				name: "/memeover rotate",
				description: "Demande confirmation puis renouvelle le token.",
				access: "Gérer le serveur",
			},
			{
				name: "/memeover remove",
				description: "Demande confirmation puis désinscrit le serveur.",
				access: "Gérer le serveur",
			},
			{
				name: "/memeover bots",
				description: "Autorise ou masque les messages et réactions des bots et applications.",
				access: "Gérer le serveur",
			},
			{
				name: "/memeover secret",
				description: "Envoie un média anonyme aux overlays connectés.",
				access: "Tous",
			},
			{
				name: "/memeover status",
				description: "Affiche la configuration, les salons et les overlays connectés.",
				access: "Gérer le serveur",
			},
			{
				name: "/memeover pause",
				description: "Met la diffusion en pause.",
				access: "Gérer le serveur",
			},
			{
				name: "/memeover resume",
				description: "Reprend la diffusion.",
				access: "Gérer le serveur",
			},
			{
				name: "/memeover help",
				description: "Liste les commandes disponibles.",
				access: "Tous",
			},
		],
	},
	selfHost: {
		title: "Héberger votre propre bot",
		description: "Choisissez l’assistant intégré ou lancez le dépôt avec Docker.",
		appTitle: "Depuis l’application",
		appSteps: [
			"Ouvrez l’onglet Serveur et choisissez un dossier d’installation.",
			"Installez le bot et Bun si nécessaire.",
			"Créez une application Discord, renseignez son ID et le token du bot, puis activez Message Content Intent dans le portail développeur.",
			"Invitez le bot, enregistrez la configuration, lancez-le et vérifiez son état.",
			"Lancez /memeover setup dans Discord et utilisez le code de configuration pour connecter vos amis.",
		],
		dockerTitle: "Avec Docker",
		dockerNote:
			"Clonez le dépôt. Copiez bot/.env.example vers .env à la racine, renseignez DISCORD_TOKEN et DISCORD_CLIENT_ID et activez Message Content Intent. Configurez PUBLIC_WS_URL avec une adresse accessible à vos amis. Gardez les tokens privés.",
		guideLabel: "Guide complet",
	},
	changelog: {
		title: "Notes de version",
		description: "Historique des versions du dépôt. Les notes de version sont rédigées en anglais.",
	},
	livechatDiscord: {
		navLabel: "LiveChat Discord",
		metaTitle: "LiveChat Discord entre amis (sans OBS) et en stream — MemeOver",
		metaDescription:
			"Transformez un salon Discord en LiveChat à l’écran entre amis. MemeOver est un overlay gratuit et open source qui fonctionne sur bureau sans OBS, et dans OBS.",
		breadcrumbHome: "MemeOver",
		kicker: "Overlay gratuit & open source",
		title: "Un LiveChat Discord entre amis, sur bureau ou dans OBS",
		intro:
			"Envoyez des images, GIFs, vidéos, sons, messages courts ou réactions dans un salon Discord et voyez-les apparaître en direct à l’écran. Inspiré du concept de LiveChat popularisé par la Cacabox, MemeOver est un outil gratuit et open source pensé pour fonctionner directement sur le bureau entre amis, sans OBS ni stream — tout en proposant aussi une source navigateur OBS.",
		disclaimer:
			"MemeOver est un projet indépendant et open source créé par Simon Hazard, non affilié à un collectif de streamers.",
		ctaDownload: "Télécharger MemeOver",
		ctaInvite: "Ajouter le bot à Discord",
		modesTitle: "Sur le bureau ou dans OBS",
		modes: [
			{
				title: "Entre amis, sans OBS",
				description:
					"Chaque ami installe l’app sur Windows, macOS ou Linux. Les images, GIFs, vidéos, sons, textes et réactions envoyés sur Discord s’affichent directement sur son écran pendant vos soirées jeu ou watch parties.",
			},
			{
				title: "En stream, avec OBS",
				description:
					"Activez la source navigateur locale de MemeOver dans votre scène OBS. Le mode « Stream uniquement » réserve les médias Discord à vos spectateurs tout en gardant votre bureau libre.",
			},
		],
		setupTitle: "Installer un LiveChat Discord en 3 étapes",
		setupSteps: [
			{
				title: "Ajoutez le bot Discord",
				description:
					"Invitez le bot officiel MemeOver sur votre serveur puis lancez /memeover setup une fois (sur tous les salons ou un salon précis).",
			},
			{
				title: "Installez l’app sur chaque PC",
				description:
					"Chaque ami installe MemeOver sur Windows, macOS ou Linux et choisit le serveur via la connexion Discord ou /memeover token.",
			},
			{
				title: "Envoyez des mèmes sur bureau ou OBS",
				description:
					"Postez une image, un GIF, une vidéo, un son, un texte ou une réaction sur Discord : tout le monde le voit en direct à l’écran ou dans la scène OBS.",
			},
		],
		relatedTitle: "Pour aller plus loin",
		commandsLink: "Voir toutes les commandes Discord",
		selfHostLink: "Héberger votre propre bot",
		faqLink: "Lire la FAQ complète",
		homeLink: "Retour à la présentation de MemeOver",
	},
	menu: {
		skip: "Aller au contenu",
		theme: "Mode sombre",
		language: "Passer en anglais",

		toggle: "Ouvrir ou fermer le menu",
		label: "Navigation principale",
		footerLabel: "Navigation du pied de page",
	},
	notFound: {
		title: "404",
		description: "Cette page n'existe pas. Elle est probablement partie chercher des mèmes.",
		backHome: "Retour à l'accueil",
	},
} as const;
