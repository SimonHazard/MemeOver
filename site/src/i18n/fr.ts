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
		fire: "Une flamme",
		skull: "Un crâne",
		partyPopper: "Un canon à confettis",
	},
	howItWorks: {
		title: "Comment ça marche",
		steps: [
			{
				title: "Ajoutez le bot",
				description:
					"Avec la permission « Gérer le serveur », ajoutez MemeOver à Discord. Lancez ensuite /memeover setup.",
			},
			{
				title: "Connectez l’app",
				description:
					"Installez MemeOver sur votre ordinateur. Avec le bot officiel, choisissez votre serveur via Discord. Vous pouvez aussi coller un code de configuration.",
			},
			{
				title: "Envoyez un GIF",
				description:
					"Postez un GIF dans un salon que le bot surveille. Il apparaît sur les écrans des amis connectés à ce serveur avec MemeOver.",
			},
		],
	},
	useCases: {
		title: "Un salon Discord, plusieurs écrans",
		description:
			"Chez vous, le GIF apparaît en grand au centre. Chez un ami, il tient dans un coin. Chacun règle son overlay.",
		items: [
			{
				title: "En jeu",
				description:
					"Un ami réagit à votre message sur Discord. Son emoji traverse votre écran en pleine partie.",
			},
			{
				title: "Soirée ciné",
				description:
					"Vous regardez un film ensemble ? Baissez le volume des sons envoyés sur Discord pour entendre les dialogues.",
			},
			{
				title: "Dans OBS",
				description:
					"Ajoutez la source navigateur de MemeOver à votre scène. Avec « Stream uniquement », vos spectateurs voient les mèmes et votre bureau reste libre.",
			},
		],
	},
	features: {
		title: "Fonctionnalités",
		items: [
			{
				title: "Connexion par code",
				description:
					"Lancez /memeover token dans Discord et collez le code dans l’app. Le code de /memeover setup fonctionne aussi.",
			},
			{
				title: "Médias Discord",
				description: "Le bot transmet les images, GIF, stickers, vidéos et fichiers audio.",
			},
			{
				title: "Mèmes anonymes",
				description: "Envoyez un mème avec /memeover secret pour masquer votre nom à l’écran.",
			},
			{
				title: "Messages et réactions",
				description:
					"Les messages courts apparaissent sur l’overlay. Les réactions flottent par-dessus les médias.",
			},
			{
				title: "Affichage",
				description:
					"Réglez la position, la taille et l’opacité des médias, leur durée et leur volume.",
			},
			{
				title: "Profils",
				description:
					"Partagez vos réglages d’affichage sans transmettre vos identifiants de connexion.",
			},
			{
				title: "Choix de l’écran",
				description:
					"Choisissez l’écran de l’overlay et lancez l’app dans la zone de notification à l’ouverture de session.",
			},
			{
				title: "Historique du bureau",
				description:
					"Retrouvez les 50 derniers éléments affichés sur votre bureau et rejouez les médias encore disponibles.",
			},
			{
				title: "Bot auto-hébergé",
				description: "Installez, configurez et lancez votre bot depuis l’onglet Serveur dédié.",
			},
			{
				title: "Mises à jour",
				description:
					"Les versions Windows, macOS et AppImage se mettent à jour automatiquement. Pour les paquets .deb et .rpm, téléchargez la nouvelle version.",
			},
		],
	},
	download: {
		title: "Télécharger",
		description:
			"Le bot est déjà sur votre serveur ? Passez directement à l’installation de l’app.",
		botStepTitle: "Ajouter le bot au serveur",
		botStepDescription:
			"Si vous avez la permission « Gérer le serveur », ajoutez le bot puis lancez /memeover setup dans Discord.",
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
					"Les légendes et les textes sont limités à 140 caractères. Au maximum 10 réactions par seconde et par serveur atteignent les overlays. Le bot hébergé désinscrit un serveur uniquement si aucun overlay n’est connecté et si aucune activité d’overlay n’a eu lieu depuis 48 heures. Relancez /memeover setup pour le reconfigurer.",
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
		app: "Application",
		guides: "Guides",
		communityTitle: "Communauté",
		invite: "Ajouter le bot Discord",
		host: "Héberger le bot",
		community: "Discord",
		madeWith: "Fait avec ❤️ par",
		author: "Simon Hazard",
		license: "Licence MIT",
		legal: "Conditions & confidentialité",
	},
	commands: {
		title: "Commandes Discord",
		description:
			"Tapez /memeover dans Discord. Pour connecter l’app à un serveur déjà configuré, utilisez /memeover token.",
		commandLabel: "Commande",
		accessLabel: "Accès",
		descriptionLabel: "Action",
		items: [
			{
				name: "/memeover setup",
				description:
					"Enregistre le serveur. Précisez un salon ou laissez le bot surveiller tous les salons.",
				access: "Gérer le serveur",
			},
			{
				name: "/memeover token",
				description: "Vous seul voyez les identifiants et le code à coller dans l’app.",
				access: "Tous",
			},
			{
				name: "/memeover rotate",
				description:
					"Remplace le token après confirmation. Les anciens codes ne fonctionneront plus.",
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
				description: "Affiche un média sans votre nom sur les overlays connectés.",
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
				name: "/memeover skip",
				description: "Demande aux overlays connectés de passer le média en cours (MemeOver 1.19+).",
				access: "Tous",
			},
			{
				name: "/memeover invite",
				description:
					"Publie une carte pour ajouter MemeOver à un autre serveur ou obtenir l’application.",
				access: "Tous",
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
		description:
			"L’onglet Serveur dédié installe le bot sur votre ordinateur. Si vous hébergez le bot sur une autre machine, vous pouvez utiliser Docker.",
		appTitle: "Depuis l’application",
		appSteps: [
			"Ouvrez Serveur dédié, puis le portail Discord. Créez une application et activez Message Content Intent dans la rubrique Bot.",
			"Dans MemeOver, renseignez l’ID de l’application et le token du bot. Invitez le bot sur votre serveur Discord.",
			"Choisissez un dossier d’installation et une adresse accessible à vos amis. Installez Bun si nécessaire, puis le serveur.",
			"Lancez le serveur. Quand son état passe à « En cours », lancez /memeover setup dans Discord.",
			"Collez le code dans MemeOver. Envoyez ensuite le code de partage à vos amis en privé.",
		],
		dockerTitle: "Avec Docker",
		dockerNote:
			"Clonez le dépôt et copiez bot/.env.example dans le fichier .env à la racine. Renseignez DISCORD_TOKEN et DISCORD_CLIENT_ID. Indiquez dans PUBLIC_WS_URL une adresse accessible à vos amis. Activez Message Content Intent dans Discord. Gardez vos tokens privés.",
		guideLabel: "Guide complet",
	},
	changelog: {
		title: "Notes de version",
		description: "Les changements de l’app, du site et du bot sont publiés en anglais.",
	},
	livechatDiscord: {
		navLabel: "LiveChat Discord",
		metaTitle: "LiveChat Discord entre amis (sans OBS) et en stream — MemeOver",
		metaDescription:
			"Transformez un salon Discord en LiveChat à l’écran entre amis. MemeOver est un overlay gratuit et open source qui fonctionne sur bureau sans OBS, et dans OBS.",
		breadcrumbHome: "MemeOver",
		title: "Le LiveChat Discord sur votre écran",
		intro:
			"Un ami poste un GIF sur Discord et il apparaît par-dessus votre jeu. Essayez avec Memo, un message ou une réaction.",
		disclaimer:
			"Simon Hazard a créé MemeOver en s’inspirant du LiveChat popularisé par la Cacabox. Ce projet gratuit et open source est indépendant de tout collectif de streamers.",
		ctaDownload: "Télécharger MemeOver",
		ctaInvite: "Ajouter le bot à Discord",
		modesTitle: "Qui voit les mèmes ?",
		modes: [
			{
				title: "Sur le bureau",
				description:
					"Chaque ami connecté avec MemeOver voit les messages du salon sur son écran et peut régler le volume des vidéos et des sons. OBS est facultatif.",
			},
			{
				title: "Dans OBS",
				description:
					"Dans l’onglet Stream, activez la source navigateur. Collez son lien dans votre scène OBS. Avec « Stream uniquement », seuls vos spectateurs voient les mèmes sur votre diffusion.",
			},
		],
		setupTitle: "Connecter un salon Discord",
		setupSteps: [
			{
				title: "Invitez le bot",
				description:
					"Ajoutez le bot officiel au serveur. Lancez /memeover setup en précisant le salon à surveiller. Sans salon, le bot les surveille tous.",
			},
			{
				title: "Choisissez le serveur",
				description:
					"Chaque ami installe MemeOver sur Windows, macOS ou Linux et se connecte avec Discord ou avec le code de /memeover token.",
			},
			{
				title: "Testez le salon",
				description:
					"Postez une image dans le salon. Vérifiez qu’elle apparaît sur votre bureau ou dans l’aperçu de votre scène OBS.",
			},
		],
		relatedTitle: "Guides MemeOver",
		commandsLink: "Commandes Discord",
		selfHostLink: "Héberger votre propre bot",
		faqLink: "FAQ",
		breadcrumbLabel: "Fil d’Ariane",
	},
	menu: {
		skip: "Aller au contenu",
		theme: "Mode sombre",
		language: "Passer en anglais",
		toggle: "Ouvrir ou fermer le menu",
		label: "Navigation principale",
		footerLabel: "Navigation du pied de page",
	},
	invite: {
		title: "Ajoutez MemeOver à votre serveur",
		description:
			"Postez un mème sur Discord et il apparaît sur l’écran de vos amis, même en pleine partie. Gratuit sur Windows, macOS et Linux.",
		redirecting: "Discord va s’ouvrir. Si rien ne se passe, utilisez le bouton.",
		cta: "Ajouter à Discord",
		download: "Télécharger l’application",
	},
	notFound: {
		title: "404",
		description: "Memo n’a pas trouvé cette page.",
		backHome: "Retour à l’accueil",
	},
} as const;
