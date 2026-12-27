export type BotLocale = "en" | "fr";

export const translations = {
	en: {
		"commands.pause.name": "pause",
		"commands.pause.description": "Pause broadcasts for this server",
		"commands.pause.duration.description": "How long to pause broadcasts",
		"commands.resume.name": "resume",
		"commands.resume.description": "Resume broadcasts for this server",
		"commands.skip.name": "skip",
		"commands.skip.description":
			"Ask connected overlays to skip the current media (MemeOver 1.19+)",
		"skip.successTitle": "Skip request sent",
		"skip.successDescription":
			"Only overlays running MemeOver 1.19+ can skip a media item if one is playing.",
		"skip.noOverlaysTitle": "No connected overlays",
		"skip.noOverlaysDescription": "No overlay is currently connected to this server.",
		"pause.successTitle": "Broadcasts paused",
		"pause.successUntil": "Paused until",
		"pause.successIndefinite": "Paused until an admin runs /memeover resume",
		"pause.invalidDurationTitle": "Unknown pause duration",
		"pause.invalidDurationDescription": "Choose one of the durations offered by Discord.",
		"resume.successTitle": "Broadcasts resumed",
		"resume.successDescription": "New memes and reactions can appear again.",
		"resume.notPausedTitle": "Broadcasts are already active",
		"resume.notPausedDescription": "There is no active pause.",
		"status.broadcasting": "Broadcasting",
		"status.broadcastingActive": "Active",
		"status.broadcastingPausedUntil": "Paused until",
		"status.broadcastingPausedIndefinite": "Paused until resumed",
		"secret.pausedTitle": "Server paused",
		"secret.pausedDescription": "An admin paused broadcasts. Try again after the pause.",
		"help.pause": "Pause all broadcasts (Manage Server). Events are dropped, not held.",
		"help.resume": "Resume broadcasts (Manage Server).",
		"help.skip": "Ask connected overlays to skip the current media (MemeOver 1.19+).",
		"commands.pause.choice.5m": "5 minutes",
		"commands.pause.choice.15m": "15 minutes",
		"commands.pause.choice.30m": "30 minutes",
		"commands.pause.choice.1h": "1 hour",
		"commands.pause.choice.2h": "2 hours",
		"commands.pause.choice.indefinite": "Until resumed",

		"evict.tokenRotatedMessage":
			"This server’s MemeOver token was changed. Paste the new setup code to reconnect.",
		"evict.guildRemovedMessage":
			"This server was removed from MemeOver. Run /memeover setup to configure it again.",
		"commands.memeover.description": "Manage MemeOver for this server",
		"commands.setup.name": "setup",
		"commands.setup.description":
			"Register this server. Omit #channel to watch all channels; specify one to add it to the list.",
		"commands.setup.channel.name": "channel",
		"commands.setup.channel.description":
			"Add a specific channel to watch (omit to watch all channels)",
		"commands.token.name": "token",
		"commands.token.description":
			"Show this server's connection credentials and setup code (only visible to you)",
		"commands.rotate.name": "rotate",
		"commands.rotate.description": "Generate a new connection token, invalidating the current one",
		"commands.remove.name": "remove",
		"commands.remove.description": "Unregister this server from MemeOver",
		"commands.bots.name": "bots",
		"commands.bots.description": "Allow or mute messages and reactions from bots and apps",
		"commands.bots.enabled.name": "enabled",
		"commands.bots.enabled.description": "Enable to listen to bots/apps; disable to mute them",
		"commands.secret.name": "secret",
		"commands.secret.description": "Send an anonymous meme with optional caption text",
		"commands.secret.media.name": "media",
		"commands.secret.media.description": "Image, GIF, video or audio file to send anonymously",
		"commands.secret.url.name": "url",
		"commands.secret.url.description":
			"Direct media link (Discord CDN, Tenor, Giphy, KLIPY, Imgur)",
		"commands.secret.text.name": "text",
		"commands.secret.text.description": "Optional caption displayed with the secret meme",
		"commands.status.name": "status",
		"commands.status.description":
			"Show bot configuration, watched channels, active overlays and uptime",
		"commands.help.name": "help",
		"commands.help.description": "List all MemeOver commands and what they do",

		"common.allChannels": "All channels",
		"common.appSetupCode": "⚡ App setup code",
		"common.cancel": "Cancel",
		"common.botAppSources": "🤖 Bots & apps",
		"common.controlOwnerOnlyDescription": "Run the command yourself to use this action.",
		"common.controlOwnerOnlyTitle": "This control is not yours",
		"common.enabled": "Enabled",
		"common.muted": "Muted",
		"common.notConfiguredDescription":
			"This server has not been set up yet. Run `/memeover setup` first.",
		"common.notConfiguredTitle": "Not configured",
		"common.openMemeOver": "Open MemeOver",
		"common.permissionDeniedDescription":
			"You need the **Manage Server** permission to use this command.",
		"common.permissionDeniedTitle": "Permission denied",
		"common.serverId": "🏠 Server ID",
		"common.serverOnlyDescription": "This command can only be used in a server.",
		"common.serverOnlyTitle": "Server only",
		"common.token": "🔑 Token",
		"common.watching": "📺 Watching",

		"bot.genericError": "An error occurred.",

		"commands.invite.name": "invite",
		"commands.invite.description": "Post a card to add MemeOver to another server or get the app",
		"help.invite":
			"Post a card in this channel with buttons to add MemeOver to another server or get the app.",
		"invite.title": "Add MemeOver to your server",
		"invite.description":
			"Post a meme on Discord and it pops up on your friends’ screens, even in the middle of a game. Free for Windows, macOS and Linux.",
		"invite.addButton": "Add to my server",
		"invite.downloadButton": "Get the app",

		"welcome.title": "MemeOver is here!",
		"welcome.description":
			"Post a meme on this server and it pops up on your friends’ screens, even in the middle of a game.",
		"welcome.steps":
			"**1.** A server manager presses **Set up this server**.\n**2.** Everyone who wants the memes gets the free app, then pastes the code from `/memeover token`.\n**3.** Post an image, a GIF, a video or a sound here.",
		"welcome.channels":
			"MemeOver will watch every channel it can see. To choose the channels instead, run `/memeover setup #channel`.",
		"welcome.setupButton": "Set up this server",
		"welcome.managerOnlyDescription":
			"Only a member with the **Manage Server** permission can set up MemeOver.",
		"welcome.alreadyConfiguredTitle": "This server is already set up",

		"cleanup.setupButton": "Set up again",
		"cleanup.notice":
			"MemeOver deleted this server’s configuration: no overlay has been active for 48 hours. A server manager can run `/memeover setup` to configure it again.",
		"cleanup.noticeTitle": "MemeOver disconnected from this server",
		"cleanup.wsMessage":
			"This server’s MemeOver configuration expired under the 48-hour retention policy. Ask a server manager to run /memeover setup, then paste the new setup code.",
		"cleanup.wsCloseReason": "Guild removed",
		"guildRemoved.wsMessage":
			"MemeOver was removed from this Discord server, so its configuration was deleted. Ask a server manager to add the bot again and run /memeover setup.",
		"guildRemoved.wsCloseReason": "Bot removed from guild",

		"help.description":
			"MemeOver streams the media posted in your Discord channels to a desktop overlay. Configure the bot below, then enter your credentials in the MemeOver app.",
		"help.remove":
			"Open a confirmation before unregistering this server from MemeOver. Requires **Manage Server**.",
		"help.rotate":
			"Open a confirmation before generating a new connection token. Connected overlays must reconnect after confirmation. Requires **Manage Server**.",
		"help.secret":
			"Send an anonymous media item to every connected overlay. Use either an uploaded file or direct URL, with optional caption text.",
		"help.bots":
			"Allow or mute media, text, and reactions posted by Discord bots, apps, and webhooks. Requires **Manage Server**.",
		"help.setup":
			"Register this server and get an app setup code. Omit `#channel` to watch all channels, or specify one to add it. Requires **Manage Server**.",
		"help.status":
			"Show bot configuration, watched channels, active overlays, and uptime. Requires **Manage Server**.",
		"help.title": "MemeOver — commands",
		"help.token":
			"Display this server's shared connection credentials and one-line app setup code (ephemeral, visible only to you).",
		"help.help": "Show this help message.",

		"remove.notConfiguredDescription": "This server is not registered with MemeOver.",
		"remove.cancelledDescription": "No configuration was changed.",
		"remove.cancelledTitle": "Removal cancelled",
		"remove.confirmButton": "Remove server",
		"remove.confirmDescription":
			"This will unregister the server from MemeOver. Connected overlays will be disconnected immediately.",
		"remove.confirmTitle": "Confirm server removal",
		"remove.successDescription":
			"This server has been removed from MemeOver. All connected overlays are disconnected immediately.",
		"remove.successTitle": "Server removed",

		"rotate.cancelledDescription": "The current connection token is still valid.",
		"rotate.cancelledTitle": "Rotation cancelled",
		"rotate.confirmButton": "Generate token",
		"rotate.confirmDescription":
			"This will invalidate the current connection token. Connected overlays must reconnect with the new token.",
		"rotate.confirmTitle": "Confirm token rotation",
		"rotate.newToken": "🔑 New token",
		"rotate.description":
			"Your previous token is now invalid. Update the MemeOver app with the new token below.\n\n⚠️ Any connected overlay will disconnect and must reconnect with this new token.",
		"rotate.title": "Token rotated",

		"secret.alreadySentDescription":
			"This exact URL was just pushed. Wait a moment before resending.",
		"secret.alreadySentTitle": "Already sent",
		"secret.attachmentExpiredDescription":
			"This Discord attachment link has expired. Upload the file again and retry `/memeover secret`.",
		"secret.attachmentExpiredTitle": "Attachment expired",
		"secret.channelNotWatchedDescription":
			"This channel is not in the MemeOver watch list. Ask a server manager to add it via `/memeover setup #channel`.",
		"secret.channelNotWatchedTitle": "Channel not watched",
		"secret.channelRequiredDescription": "This command must be used inside a text channel.",
		"secret.channelRequiredTitle": "Channel required",
		"secret.mediaRequiredDescription":
			"Attach a media file or provide a direct URL, then optionally add `text` as the caption.",
		"secret.mediaRequiredTitle": "Media required",
		"secret.successDescription":
			"Your anonymous meme was pushed to every connected overlay in this server. Your name is not shown on the overlays.",
		"secret.successDescriptionWithText":
			"Your anonymous meme and caption were pushed to every connected overlay. Your name is not shown on the overlays.",
		"secret.successTitle": "Secret meme sent",
		"secret.unsupportedTypeDescription":
			"The media must be an image, GIF, video, or audio file (`.png`, `.jpg`, `.gif`, `.mp4`, `.webm`, `.mp3`, …).",
		"secret.unsupportedTypeTitle": "Unsupported media type",
		"secret.urlNotAllowedDescription":
			"Only links from Discord CDN, Tenor, Giphy, KLIPY, or Imgur are accepted. Paste a direct image/GIF/video URL from one of these hosts.",
		"secret.urlNotAllowedTitle": "URL not allowed",

		"setup.configuredTitle": "MemeOver configured",
		"setup.description":
			"Paste the setup code below into the MemeOver app to connect in one step.\n\n_Tip: run `/memeover setup #channel` to add a channel to the watch list._",
		"setup.unsupportedChannelDescription":
			"MemeOver cannot watch a category or a forum. Choose a channel where people post messages, or leave the option empty to watch every channel. Nothing was changed.",
		"setup.unsupportedChannelTitle": "This channel cannot be watched",
		"setup.updatedTitle": "MemeOver updated",

		"bots.enabledTitle": "Bots & apps enabled",
		"bots.enabledDescription":
			"MemeOver now listens to media, text, and reactions from Discord bots, apps, and webhooks in watched channels.",
		"bots.mutedTitle": "Bots & apps muted",
		"bots.mutedDescription":
			"MemeOver now ignores media, text, and reactions from Discord bots, apps, and webhooks.",

		"status.activeOverlays": "🖥️ Active overlays",
		"status.notConfigured": "❌ Not configured — run `/memeover setup`",
		"status.registered": "🔌 Registered",
		"status.registeredYes": "✅ Yes",
		"status.title": "MemeOver status",
		"status.uptime": "⏱️ Uptime",

		"token.title": "MemeOver connection credentials for this server",
	},
	fr: {
		"commands.pause.name": "pause",
		"commands.pause.description": "Mettre en pause la diffusion de ce serveur",
		"commands.pause.duration.description": "Durée de la pause",
		"commands.resume.name": "resume",
		"commands.resume.description": "Reprendre la diffusion de ce serveur",
		"commands.skip.name": "skip",
		"commands.skip.description":
			"Demander aux overlays connectés de passer le média en cours (MemeOver 1.19+)",
		"skip.successTitle": "Demande envoyée",
		"skip.successDescription":
			"Seuls les overlays sous MemeOver 1.19+ peuvent passer un média si la lecture est en cours.",
		"skip.noOverlaysTitle": "Aucun overlay connecté",
		"skip.noOverlaysDescription": "Aucun overlay n’est connecté à ce serveur pour le moment.",
		"pause.successTitle": "Diffusion en pause",
		"pause.successUntil": "En pause jusqu’à",
		"pause.successIndefinite": "En pause jusqu’à /memeover resume par un administrateur",
		"pause.invalidDurationTitle": "Durée de pause inconnue",
		"pause.invalidDurationDescription": "Choisissez l’une des durées proposées par Discord.",
		"resume.successTitle": "Diffusion reprise",
		"resume.successDescription": "Les nouveaux médias et réactions peuvent de nouveau apparaître.",
		"resume.notPausedTitle": "La diffusion est déjà active",
		"resume.notPausedDescription": "Aucune pause en cours.",
		"status.broadcasting": "Diffusion",
		"status.broadcastingActive": "Active",
		"status.broadcastingPausedUntil": "En pause jusqu’à",
		"status.broadcastingPausedIndefinite": "En pause jusqu’à la reprise",
		"secret.pausedTitle": "Serveur en pause",
		"secret.pausedDescription":
			"Un administrateur a mis la diffusion en pause. Réessayez après la pause.",
		"help.pause":
			"Mettre toute la diffusion en pause (Gérer le serveur). Les événements sont ignorés, pas conservés.",
		"help.resume": "Reprendre la diffusion (Gérer le serveur).",
		"help.skip": "Demander aux overlays connectés de passer le média en cours (MemeOver 1.19+).",
		"commands.pause.choice.5m": "5 minutes",
		"commands.pause.choice.15m": "15 minutes",
		"commands.pause.choice.30m": "30 minutes",
		"commands.pause.choice.1h": "1 heure",
		"commands.pause.choice.2h": "2 heures",
		"commands.pause.choice.indefinite": "Jusqu’à la reprise",

		"evict.tokenRotatedMessage":
			"Le jeton MemeOver de ce serveur a changé. Collez le nouveau code de configuration pour vous reconnecter.",
		"evict.guildRemovedMessage":
			"Ce serveur a été retiré de MemeOver. Exécutez /memeover setup pour le configurer à nouveau.",
		"commands.memeover.description": "Gérer MemeOver sur ce serveur",
		"commands.setup.name": "setup",
		"commands.setup.description":
			"Configurer ce serveur. Omettez #salon pour écouter tous les salons; indiquez-en un pour l'ajouter.",
		"commands.setup.channel.name": "channel",
		"commands.setup.channel.description": "Ajouter un salon précis à écouter",
		"commands.token.name": "token",
		"commands.token.description":
			"Afficher les identifiants du serveur et le code de configuration (visible par vous seul)",
		"commands.rotate.name": "rotate",
		"commands.rotate.description": "Générer un nouveau jeton de connexion",
		"commands.remove.name": "remove",
		"commands.remove.description": "Retirer ce serveur de MemeOver",
		"commands.bots.name": "bots",
		"commands.bots.description": "Autoriser ou masquer les messages et réactions des bots et apps",
		"commands.bots.enabled.name": "enabled",
		"commands.bots.enabled.description":
			"Activez pour écouter les bots/apps ; désactivez pour les masquer",
		"commands.secret.name": "secret",
		"commands.secret.description": "Envoyer un meme anonyme avec une légende optionnelle",
		"commands.secret.media.name": "media",
		"commands.secret.media.description": "Image, GIF, vidéo ou audio à envoyer anonymement",
		"commands.secret.url.name": "url",
		"commands.secret.url.description":
			"Lien direct vers un média (Discord CDN, Tenor, Giphy, KLIPY, Imgur)",
		"commands.secret.text.name": "text",
		"commands.secret.text.description": "Légende optionnelle affichée avec le meme",
		"commands.status.name": "status",
		"commands.status.description":
			"Afficher la configuration, les salons écoutés, les overlays actifs et l'uptime",
		"commands.help.name": "help",
		"commands.help.description": "Lister les commandes MemeOver",

		"common.allChannels": "Tous les salons",
		"common.appSetupCode": "⚡ Code de configuration app",
		"common.cancel": "Annuler",
		"common.botAppSources": "🤖 Bots & apps",
		"common.controlOwnerOnlyDescription":
			"Lancez la commande vous-même pour utiliser cette action.",
		"common.controlOwnerOnlyTitle": "Ce contrôle ne vous appartient pas",
		"common.enabled": "Activé",
		"common.muted": "Masqué",
		"common.notConfiguredDescription":
			"Ce serveur n'est pas encore configuré. Lancez `/memeover setup` d'abord.",
		"common.notConfiguredTitle": "Non configuré",
		"common.openMemeOver": "Ouvrir MemeOver",
		"common.permissionDeniedDescription":
			"Vous avez besoin de la permission **Gérer le serveur** pour utiliser cette commande.",
		"common.permissionDeniedTitle": "Permission refusée",
		"common.serverId": "🏠 ID du serveur",
		"common.serverOnlyDescription": "Cette commande ne peut être utilisée que dans un serveur.",
		"common.serverOnlyTitle": "Serveur uniquement",
		"common.token": "🔑 Jeton",
		"common.watching": "📺 Écoute",

		"bot.genericError": "Une erreur est survenue.",

		"commands.invite.name": "invite",
		"commands.invite.description":
			"Publier une carte pour ajouter MemeOver à un autre serveur ou obtenir l’app",
		"help.invite":
			"Publie dans ce salon une carte avec des boutons pour ajouter MemeOver à un autre serveur ou obtenir l’app.",
		"invite.title": "Ajoutez MemeOver à votre serveur",
		"invite.description":
			"Postez un meme sur Discord et il apparaît sur l’écran de vos amis, même en pleine partie. Gratuit sur Windows, macOS et Linux.",
		"invite.addButton": "Ajouter à mon serveur",
		"invite.downloadButton": "Télécharger l’app",

		"welcome.title": "MemeOver est là !",
		"welcome.description":
			"Postez un meme sur ce serveur et il apparaît sur l’écran de vos amis, même en pleine partie.",
		"welcome.steps":
			"**1.** Un gestionnaire du serveur appuie sur **Configurer ce serveur**.\n**2.** Chaque personne qui veut voir les memes télécharge l’app gratuite, puis y colle le code donné par `/memeover token`.\n**3.** Postez ici une image, un GIF, une vidéo ou un son.",
		"welcome.channels":
			"MemeOver écoutera tous les salons qu’il peut voir. Pour choisir les salons, lancez plutôt `/memeover setup #salon`.",
		"welcome.setupButton": "Configurer ce serveur",
		"welcome.managerOnlyDescription":
			"Seul un membre avec la permission **Gérer le serveur** peut configurer MemeOver.",
		"welcome.alreadyConfiguredTitle": "Ce serveur est déjà configuré",

		"cleanup.setupButton": "Configurer à nouveau",
		"cleanup.notice":
			"MemeOver a supprimé la configuration de ce serveur : aucun overlay n’a été actif depuis 48 heures. Un gestionnaire du serveur peut lancer `/memeover setup` pour le reconfigurer.",
		"cleanup.noticeTitle": "MemeOver déconnecté de ce serveur",
		"cleanup.wsMessage":
			"La configuration MemeOver de ce serveur a expiré selon la règle de conservation de 48 heures. Demandez à un gestionnaire du serveur de lancer /memeover setup, puis collez le nouveau code de configuration.",
		"cleanup.wsCloseReason": "Serveur retiré",
		"guildRemoved.wsMessage":
			"MemeOver a été retiré de ce serveur Discord : sa configuration a été supprimée. Demandez à un gestionnaire du serveur de réinviter le bot et de lancer /memeover setup.",
		"guildRemoved.wsCloseReason": "Bot retiré du serveur",

		"help.description":
			"MemeOver envoie les médias postés dans vos salons Discord vers un overlay desktop. Configurez le bot ci-dessous, puis entrez vos identifiants dans l'app MemeOver.",
		"help.remove":
			"Ouvre une confirmation avant de retirer ce serveur de MemeOver. Requiert **Gérer le serveur**.",
		"help.rotate":
			"Ouvre une confirmation avant de générer un nouveau jeton de connexion. Les overlays connectés devront se reconnecter après confirmation. Requiert **Gérer le serveur**.",
		"help.secret":
			"Envoie un média anonyme à tous les overlays connectés. Utilisez un fichier uploadé ou une URL directe, avec une légende optionnelle.",
		"help.bots":
			"Autorise ou masque les médias, textes et réactions publiés par des bots Discord, apps et webhooks. Requiert **Gérer le serveur**.",
		"help.setup":
			"Enregistre ce serveur et fournit un code de configuration app. Omettez `#salon` pour écouter tous les salons, ou indiquez-en un pour l'ajouter. Requiert **Gérer le serveur**.",
		"help.status":
			"Affiche la configuration du bot, les salons écoutés, les overlays actifs et l'uptime. Requiert **Gérer le serveur**.",
		"help.title": "MemeOver — commandes",
		"help.token":
			"Affiche les identifiants de connexion partagés de ce serveur et un code de configuration app en une ligne (éphémère, visible uniquement par vous).",
		"help.help": "Affiche ce message d'aide.",

		"remove.notConfiguredDescription": "Ce serveur n'est pas enregistré dans MemeOver.",
		"remove.cancelledDescription": "Aucune configuration n'a été modifiée.",
		"remove.cancelledTitle": "Retrait annulé",
		"remove.confirmButton": "Retirer le serveur",
		"remove.confirmDescription":
			"Cette action désinscrit le serveur de MemeOver. Les overlays connectés seront déconnectés immédiatement.",
		"remove.confirmTitle": "Confirmer le retrait du serveur",
		"remove.successDescription":
			"Ce serveur a été retiré de MemeOver. Les overlays connectés sont déconnectés immédiatement.",
		"remove.successTitle": "Serveur retiré",

		"rotate.cancelledDescription": "Le jeton de connexion actuel reste valide.",
		"rotate.cancelledTitle": "Renouvellement annulé",
		"rotate.confirmButton": "Générer un jeton",
		"rotate.confirmDescription":
			"Cette action invalide le jeton de connexion actuel. Les overlays connectés devront se reconnecter avec le nouveau jeton.",
		"rotate.confirmTitle": "Confirmer le renouvellement du jeton",
		"rotate.newToken": "🔑 Nouveau jeton",
		"rotate.description":
			"Votre ancien jeton est maintenant invalide. Mettez à jour l'app MemeOver avec le nouveau jeton ci-dessous.\n\n⚠️ Les overlays connectés seront déconnectés et devront se reconnecter avec ce nouveau jeton.",
		"rotate.title": "Jeton renouvelé",

		"secret.alreadySentDescription":
			"Cette URL vient déjà d'être envoyée. Attendez un moment avant de la renvoyer.",
		"secret.alreadySentTitle": "Déjà envoyé",
		"secret.attachmentExpiredDescription":
			"Ce lien de pièce jointe Discord a expiré. Uploadez le fichier à nouveau puis relancez `/memeover secret`.",
		"secret.attachmentExpiredTitle": "Pièce jointe expirée",
		"secret.channelNotWatchedDescription":
			"Ce salon n'est pas dans la liste MemeOver. Demandez à un gestionnaire du serveur de l'ajouter avec `/memeover setup #salon`.",
		"secret.channelNotWatchedTitle": "Salon non écouté",
		"secret.channelRequiredDescription": "Cette commande doit être utilisée dans un salon texte.",
		"secret.channelRequiredTitle": "Salon requis",
		"secret.mediaRequiredDescription":
			"Ajoutez un fichier média ou fournissez une URL directe, puis ajoutez éventuellement `text` comme légende.",
		"secret.mediaRequiredTitle": "Média requis",
		"secret.successDescription":
			"Votre meme anonyme a été envoyé à tous les overlays connectés de ce serveur. Votre nom n'apparaît pas sur les overlays.",
		"secret.successDescriptionWithText":
			"Votre meme anonyme et sa légende ont été envoyés à tous les overlays connectés. Votre nom n'apparaît pas sur les overlays.",
		"secret.successTitle": "Meme secret envoyé",
		"secret.unsupportedTypeDescription":
			"Le média doit être une image, un GIF, une vidéo ou un fichier audio (`.png`, `.jpg`, `.gif`, `.mp4`, `.webm`, `.mp3`, …).",
		"secret.unsupportedTypeTitle": "Type de média non pris en charge",
		"secret.urlNotAllowedDescription":
			"Seuls les liens Discord CDN, Tenor, Giphy, KLIPY ou Imgur sont acceptés. Collez une URL directe image/GIF/vidéo depuis l'un de ces services.",
		"secret.urlNotAllowedTitle": "URL non autorisée",

		"setup.configuredTitle": "MemeOver configuré",
		"setup.description":
			"Collez le code de configuration ci-dessous dans l'app MemeOver pour vous connecter en une étape.\n\n_Astuce : lancez `/memeover setup #salon` pour ajouter un salon à écouter._",
		"setup.unsupportedChannelDescription":
			"MemeOver ne peut pas écouter une catégorie ni un forum. Choisissez un salon où l'on poste des messages, ou laissez l'option vide pour écouter tous les salons. Rien n'a été modifié.",
		"setup.unsupportedChannelTitle": "Ce salon ne peut pas être écouté",
		"setup.updatedTitle": "MemeOver mis à jour",

		"bots.enabledTitle": "Bots & apps activés",
		"bots.enabledDescription":
			"MemeOver écoute maintenant les médias, textes et réactions des bots Discord, apps et webhooks dans les salons surveillés.",
		"bots.mutedTitle": "Bots & apps masqués",
		"bots.mutedDescription":
			"MemeOver ignore maintenant les médias, textes et réactions des bots Discord, apps et webhooks.",

		"status.activeOverlays": "🖥️ Overlays actifs",
		"status.notConfigured": "❌ Non configuré — lancez `/memeover setup`",
		"status.registered": "🔌 Enregistré",
		"status.registeredYes": "✅ Oui",
		"status.title": "Statut MemeOver",
		"status.uptime": "⏱️ Temps en ligne",

		"token.title": "Identifiants de connexion MemeOver de ce serveur",
	},
} as const;

export type BotTranslationKey = keyof typeof translations.en;

export function resolveBotLocale(locale: string | null | undefined): BotLocale {
	return locale?.toLowerCase().startsWith("fr") ? "fr" : "en";
}

export function interactionLocale(source: {
	locale?: string | null;
	guildLocale?: string | null;
}): BotLocale {
	return resolveBotLocale(source.locale ?? source.guildLocale);
}

export function t(locale: BotLocale, key: BotTranslationKey): string {
	return translations[locale][key] ?? translations.en[key];
}

export function frLocalization(key: BotTranslationKey): { fr: string } {
	return { fr: t("fr", key) };
}
