<div align="center">

# MemeOver

**Send memes to your friends' screen, live from Discord.**

MemeOver is a desktop overlay app and Discord bot that lets a group share images,
GIFs, videos, audio, reactions and text directly on each other's screens. Inspired by
Cacabox's LiveChat, which ran through OBS for streamers, MemeOver is a standalone app
that works without streaming.

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Latest Release](https://img.shields.io/github/v/release/SimonHazard/MemeOver)](https://github.com/SimonHazard/MemeOver/releases/latest)

[Website](https://memeover.app) · [Download](https://github.com/SimonHazard/MemeOver/releases/latest) · [Report a bug](https://github.com/SimonHazard/MemeOver/issues)

</div>

---

## MemeOver at a glance

Connect the app with a setup code from Discord or choose a server through Discord sign-in on
the official bot. Then share memes with your connected friends. Streaming is optional.

```mermaid
flowchart TD
    discord["Discord server<br/>Images · GIFs · videos · audio<br/>Stickers · text · reactions"]
    bot["MemeOver bot — hosted or self-hosted<br/>Watched channels · anonymous sends<br/>Server-wide pause / resume"]

    discord -->|Messages and reactions| bot

    subgraph computer["Each friend's computer — Windows / macOS / Linux"]
        app["MemeOver desktop app<br/>Display settings and saved profiles<br/>Author filters · skip · clear queue"]
        desktop["Desktop overlay<br/>Memes over your desktop<br/>Independent desktop mute"]
        history["Local history and replay<br/>Desktop playback only"]
        server["Optional local web server<br/>127.0.0.1:4466 by default"]
        source["Browser source in streaming software<br/>Transparent memes and source audio<br/>Own connection and playback queue"]

        app -.->|Customize and control| desktop
        desktop -->|Displayed media| history
        app -->|Enable in the Stream tab| server
        server -->|Copy the source link into your scene| source
        app -.->|Live skip, clear and filters| source
    end

    bot -->|Live events over WebSocket| desktop
    bot -->|Live events over a separate WebSocket| source
    source --> viewers["Stream viewers<br/>Memes layered over the scene"]
```

- **Desktop and stream** (default): both players can show memes; their playback is independent.
- **Stream only**: desktop media, text, reactions and sound are suppressed; history recording
  and Replay are disabled. There is no desktop fallback if the browser source is unavailable.
- The browser source is **off by default**. Keep MemeOver running on the same computer as
  your streaming software. Disabling the source restores desktop playback immediately.
- Browser sources created with **Current settings** follow display changes automatically.
  Skip, clear and moderation filters reach an already loaded source live.

---

<details>
<summary><b>Version française</b></summary>

## Ce que fait MemeOver

Projet inspiré du LiveChat de la Cacabox, qui fonctionnait avec OBS pour les streamers :
MemeOver est une application autonome qui fonctionne sans streamer.

- Affiche les médias envoyés depuis Discord directement en overlay.
- Prend en charge images, GIFs, vidéos, audio, stickers, textes et réactions.
- Permet de choisir position, taille, opacité, durée, son et écran cible.
- Permet de régler le pseudo, l'avatar et son halo, la légende, leurs couleurs et leurs contours, et la durée de chaque animation.
- Sauvegarde plusieurs profils d'affichage sans inclure les identifiants Discord. Deux profils sont fournis : **Effet surprise** et **MemeOver Classic**. Ce sont des points de départ : chaque réglage reste modifiable ensuite. Les trois derniers affichages remplacés par un profil sont gardés automatiquement.
- Conserve un historique local pour rejouer les derniers médias reçus.
- Avec la connexion Discord : montre qui est connecté, renvoie un élément de l’historique à une seule personne et masque quelqu’un pour vous seul.
- Fournit un code `memeover://setup` pour connecter l'app en un copier-coller.
- Se met à jour automatiquement via les releases GitHub.
- Crée votre bot self-host depuis l'onglet Serveur de l'app.
- Envoie un média anonyme avec `/memeover secret` et affiche l'état avec `/memeover status`.
- Démarre dans le tray à l'ouverture de session.
- Lit les GIF Discord au format vidéo (gifv).
- Fonctionne sur Windows, macOS et Linux.

## Fonctionnement

1. Invitez le bot MemeOver sur votre serveur Discord.
2. Appuyez sur **Configurer ce serveur** dans son message de bienvenue, ou lancez `/memeover setup` pour enregistrer le serveur, ou `/memeover setup #salon` pour surveiller un salon précis.
3. Dans le **Tableau de bord** ou l’assistant, choisissez l’onglet **Avec Discord** puis **Continuer avec Discord** pour le bot officiel, ou collez le code fourni par le bot dans l’onglet **Code de configuration**.
4. Envoyez un média, un message ou une réaction dans un salon surveillé.
5. Le contenu apparaît sur les overlays connectés.

Dans l’onglet **Overlay**, cliquez sur **Tester sur mon écran** pour garder un exemple affiché sur
votre bureau. Il suit vos réglages en direct, même avant la sauvegarde. Si l’overlay est fermé, le
bouton l’ouvre. Pour voir une lecture complète avec vos réglages enregistrés, cliquez sur l’état de
l’overlay, puis sur **Memo fantôme** ou **Memo au casque**. Les essais fonctionnent sans bot et
restent hors de l’historique.

En haut de l’onglet **Overlay**, l’aperçu occupe toute la largeur si la fenêtre fait au moins
768 × 640 pixels. Un geste de
défilement vers le bas le range d’un coup à côté des réglages. Tout en haut, défilez encore vers le
haut pour l’agrandir. Le bouton dans son titre fait la même chose.

Pour régler l’overlay à la souris, cliquez sur **Modifier** sous l’aperçu, ou directement sur un
élément de l’aperçu. Faites glisser le média, l’avatar, le pseudo ou le texte. Tirez sur le coin
jaune pour changer la taille de l’élément sélectionné. Les flèches du clavier permettent d’affiner
sa position. L’élément reste accroché au média : un texte placé en dessous y reste, que le média soit
en paysage, en portrait ou carré. Déplacer le média emporte tout ce qui l’entoure. Vous pouvez aussi
verrouiller un élément, ou garder le pseudo et l’avatar ensemble.

**Tester sur mon écran** est aussi dans l’éditeur. Un test lancé depuis l’onglet continue quand
vous ouvrez ou fermez l’éditeur. Choisissez un exemple ou cliquez sur **Tester chaque
format** pour les essayer tous. Les messages reçus restent prioritaires. Quitter l’onglet Overlay
arrête le test. La source navigateur OBS ne reçoit pas les exemples. Une capture de l’écran entier
peut les montrer.

**Sauvegarder** enregistre vos modifications sans fermer l’éditeur. Le raccourci Ctrl+S (⌘S sur
Mac) fait la même chose dans l’éditeur et dans l’onglet. Le pseudo et le texte de test restent dans
l’éditeur.

Les déplacements s’appliquent autour d’un média. Un message sans média garde votre style, avec le
texte juste sous le pseudo.

Après **Continuer avec Discord**, autorisez l’accès dans votre navigateur puis cliquez sur **Connecter**
à côté d’un serveur déjà configuré. Une fois connecté, le tableau de bord résume la connexion sur une ligne ; **Changer** la rouvre. Actualisez la liste après la configuration d’un serveur. Reconnectez-vous à Discord pour
voir un nouveau serveur commun ou de nouveaux droits. L’app garde la session du bot officiel sur
cet appareil. Elle expire après trente jours d’inactivité. **Se déconnecter** révoque cette session
et laisse les paramètres déjà enregistrés pour l’overlay. Vous pouvez retirer séparément
l’autorisation dans les applications autorisées de Discord. [Détails sur les données de session](docs/discord-login.md#confidentialité-de-la-connexion-discord).

Avec la connexion Discord et le bot officiel, le **Tableau de bord** liste les personnes connectées à
votre serveur. **Masquer** cache les MemeOvers et les réactions d’une personne sur votre overlay
uniquement, sans l’en avertir. Dans l’historique, **Envoyer à…** affiche un élément sur l’overlay
d’une seule personne, signé de votre pseudo. Les personnes connectées avec un code de configuration
sont comptées sans nom et ne peuvent pas recevoir d’envoi ciblé. Si vous avez déjà un code, vous
pouvez vous connecter avec Discord depuis le Tableau de bord sans choisir à nouveau votre serveur.
Votre pseudo et votre avatar deviennent alors visibles des autres personnes connectées avec Discord
sur ce serveur.

Par défaut, l'app utilise le bot hébergé. Pour du self-host, activez le **Mode expert** dans l'onglet
**Code de configuration** : l'URL WebSocket, l'ID du serveur et le token se saisissent alors séparément.
L'historique local s'affiche sous la connexion ; ses réglages, les auteurs masqués et **Lancer au démarrage**
sont dans l'onglet **Paramètres**.

## Streamer avec MemeOver

### Twitch (alpha, facultatif)

Cette intégration expérimentale peut être modifiée ou retirée à tout moment.

L'intégration Twitch affiche les emotes, récompenses de points de chaîne, subs, raids et cheers
sur l'overlay du bureau. Elle est désactivée par défaut. Connectez votre compte dans **Stream**,
puis activez les événements. `!meme <lien direct>` affiche un média ; `!say <texte>` affiche un
texte lorsque vous activez cette commande. Les deux commandes sont réservées par défaut aux
modérateurs et au streamer. Les suppressions et exclusions du chat retirent les contenus concernés.
Les événements Twitch ne sont pas transmis à la source navigateur et ne s'affichent donc pas en
mode **Stream uniquement**. Le navigateur vous demande l’autorisation sur Twitch avec le code affiché par MemeOver.

**Points de chaîne.** Dans **Stream → Twitch**, ouvrez la gestion des récompenses de votre chaîne. Créez une récompense personnalisée active avec saisie obligatoire et choisissez son coût. Dans MemeOver, actualisez la liste, sélectionnez la récompense et activez les événements. Les spectateurs peuvent alors dépenser leurs points pour afficher un texte ou un lien média direct pris en charge. L’affichage commence dès l’échange. Les remboursements se gèrent sur Twitch.

L'onglet **Stream** de l'app présente les problèmes connus à l'image et au son, avec quelques
pistes. Il est en bêta : il peut changer ou disparaître à tout moment.

### Source navigateur

Désactivée par défaut. Une fois activée dans l'onglet **Stream**, MemeOver sert une page
sur `127.0.0.1` uniquement (port 4466 par défaut, modifiable). Copiez le lien et ajoutez une
source navigateur à la résolution de votre stream dans votre logiciel de stream, en la
laissant active quand elle est masquée : les memes s'affichent au-dessus de n'importe quelle
scène, capture de jeu comprise. Selon le logiciel, leur son peut avoir sa propre entrée dans
le mixeur.

- Le lien contient le token du serveur, après le `#` (jamais envoyé au serveur local) :
  ne le montrez pas en stream et ne partagez pas les fichiers de scènes de votre logiciel, qui
  peuvent le conserver en clair. S'il fuite, faites lancer `/memeover rotate` par un gestionnaire
  du serveur, collez le nouveau code dans le Tableau de bord, puis copiez le nouveau lien.
- Avec **Réglages actuels**, la source suit les changements d’affichage automatiquement. Si vous avez déjà une source, remplacez son lien une fois pour activer ce suivi. Les profils enregistrés et les réglages par défaut gardent leur apparence. Après un changement de connexion, remplacez le lien.
- Passer un meme, vider la file, masquer un auteur et le choix sur les memes anonymes agissent
  aussi sur une source déjà chargée, presque aussitôt quand un meme est affiché, tant que
  MemeOver est lancé.
  La pause et le retrait d’un élément de la file agissent uniquement sur le bureau. La connexion de la source ne confirme pas la lecture.
  « Passer » reste disponible lorsqu'une source est chargée, même si l'overlay du bureau est
  fermé ou vide. Les passages successifs et les vidages de file gardent leur ordre ; si une
  source suspendue manque plus de 64 actions, elle abandonne les memes en cours et en attente.
- L'onglet **Stream** indique si une source est connectée, si son lien est refusé ou si son son
  est bloqué. Si le serveur local ne peut pas démarrer, MemeOver réessaie et le signale sur
  l'overlay du bureau.
- Une source masquée mais active reçoit toujours les memes : ils passent sans être vus, et leur
  son peut rester audible selon le logiciel.
- Désactiver la source ou changer de port prend effet au redémarrage de MemeOver.
- Fermer MemeOver arrête les sources déjà chargées en quelques secondes. Elles reprennent
  seules quand MemeOver sert à nouveau la page (recopiez le lien si le port a changé).
- Si votre logiciel s'ouvre avant MemeOver, la page ne peut pas se charger : une fois MemeOver
  lancé, actualisez la source.
- Dans **Stream**, choisissez **Bureau et stream** (par défaut) ou **Stream uniquement**.
  Ce dernier masque immédiatement médias, textes, réactions et son du bureau tant que la source
  est activée, même si elle ne fonctionne plus. Désactiver volontairement la source rétablit
  l'affichage du bureau sans attendre le redémarrage ; le choix est conservé pour sa prochaine
  activation. Le son coupé du bureau reste indépendant. Les contenus masqués ne sont pas
  conservés pour être rejoués au retour sur le bureau. Dans ce mode, l'historique n'enregistre
  rien et « Rejouer » est désactivé : l'historique du tableau de bord le signale.
- Pour ne pas entendre les memes deux fois, coupez le son de l'overlay du bureau depuis
  l'onglet **Stream** ou le menu de la barre système (« Couper le son de l'overlay »).
- Le lien retient la taille de l'écran de l'overlay : le texte et les bordures gardent les mêmes
  proportions qu'à l'écran, quelle que soit la résolution de la source. Recopiez-le si vous
  déplacez l'overlay sur un écran d'une autre taille.
- La page demande un moteur de navigateur récent (Chromium 111, Safari 16.4 ou équivalent) : si
  l'affichage est incomplet ou vide, mettez à jour votre logiciel de stream.

## Commandes Discord

| Commande | Permission | Description |
| --- | --- | --- |
| `/memeover setup [#salon]` | Gérer le serveur | Enregistre le serveur; sans salon, tous les salons sont surveillés |
| `/memeover token` | Tous | Affiche les identifiants et le setup code, visibles uniquement par vous |
| `/memeover rotate` | Gérer le serveur | Demande confirmation, régénère le token et invalide l'ancien |
| `/memeover remove` | Gérer le serveur | Demande confirmation puis désinscrit le serveur de MemeOver |
| `/memeover bots enabled:<true\|false>` | Gérer le serveur | Autorise ou masque les messages et réactions des bots/apps |
| `/memeover secret [media] [url] [text]` | Tous | Envoie un média anonyme aux overlays connectés |
| `/memeover status` | Gérer le serveur | Affiche configuration, salons surveillés, overlays actifs et uptime |
| `/memeover pause duration:<5m\|15m\|30m\|1h\|2h\|indefinite>` | Gérer le serveur | Met en pause la diffusion; les événements sont ignorés |
| `/memeover resume` | Gérer le serveur | Reprend la diffusion |
| `/memeover skip` | Tous | Demande aux overlays connectés de passer le média en cours (MemeOver 1.19+) |
| `/memeover invite` | Tous | Publie une carte pour ajouter MemeOver à un autre serveur ou obtenir l'app |
| `/memeover help` | Tous | Liste les commandes disponibles |

## Développement

Le [guide de contribution](CONTRIBUTING.md#français) indique les premiers scénarios à vérifier avec des données fictives.

Les [idées produit](docs/feature-ideas.md) restent hors du périmètre à développer tant qu'elles ne font pas l'objet d'une demande explicite.

### Prérequis

- [Bun](https://bun.sh/) 1.4.5+ (CI et Docker utilisent 1.4.5 ; l’application vérifie ce minimum pour le bot local)
- [Rust](https://www.rust-lang.org/) 1.94+

### Installation

```bash
bun install
```

### Configuration locale

Pour `bun run dev:bot`, copiez `bot/.env.example` vers `bot/.env`, puis renseignez :
Pour Docker Compose, utilisez un `.env` à la racine du repo.

```env
DISCORD_TOKEN=votre_token_bot
DISCORD_CLIENT_ID=votre_application_id
```

Dans le Discord Developer Portal, activez aussi `Bot > Privileged Gateway Intents > Message Content Intent`.
Sans cet intent, Discord refuse la connexion avec `Used disallowed intents`.

Variables optionnelles :

```env
WS_PORT=3001
PUBLIC_WS_URL=wss://bot.memeover.app/ws
LOGTAIL_TOKEN=
METRICS_TOKEN=
GIF_VIDEO_LOOKUP=true
RESIZED_IMAGES=true
PUBLIC_BOT_CLIENT_ID=
```

`PUBLIC_WS_URL` est incluse dans les setup codes générés par le bot. Pour le site,
`PUBLIC_BOT_CLIENT_ID` sert à construire les liens d'invitation du bot.
`RESIZED_IMAGES=false` fait charger les images d'origine à tous les overlays, au lieu des copies
réduites par Discord, sans mise à jour de l'app.

Pour un GIF imgur ou GIPHY collé dans Discord, le bot interroge le site qui l'héberge et envoie
sa version MP4 quand elle est bien plus légère. `GIF_VIDEO_LOOKUP=false` désactive ces requêtes.

### Scripts utiles

```bash
bun run dev:app       # App desktop Tauri
bun run dev:bot       # Bot Discord + serveur WebSocket
bun run dev:site      # Site Astro
bun run lint          # Biome lint read-only
bun run check         # Biome check read-only
bun run check:fix     # Biome check avec corrections
bun run typecheck     # TypeScript bot/app/shared/ui
bun run test          # Tests Bun ciblés
```

## Structure du projet

```text
app/          App desktop Tauri
bot/          Bot Discord et serveur temps réel
shared/       Types, schémas et constantes partagés
packages/ui/  Composants UI partagés
site/         Site web Astro
```

## Déploiement

GitHub Actions vérifie le projet, prépare les releases de l’application et déploie le site :

- [CI](.github/workflows/ci.yml)
- [App release](.github/workflows/app-release.yml)
- [Site deploy](.github/workflows/site-deploy.yml)
- [Site refresh after an app release](.github/workflows/site-refresh.yml)

La CI vérifie le code, les typages et les tests rapides pour chaque PR. Elle construit
l’app et le site et lance les tests longs selon les fichiers modifiés. Le contrôle
`status` regroupe les résultats, y compris le build Docker du bot, et doit être configuré
comme obligatoire avant fusion. Le build Docker de validation ne publie aucune image.
Sur `main`, le job `bot-image` publie l’image GHCR seulement après la réussite de `status`.
Les runners Ubuntu de CI utilisent 24.04 et les actions JavaScript utilisent Node 24.
Les PR externes et Dependabot exécutent uniquement la CI, sans preview ni déploiement
Cloudflare. Les previews sont réservées aux PR internes au dépôt.

Publier une release `app-v*` déclenche automatiquement le build et le déploiement du site
depuis `main`, avec la version dans le nom du run. Créer un brouillon de release
ne déclenche pas ce rafraîchissement.
Le déploiement attend une approbation manuelle si des reviewers obligatoires sont
configurés sur l’environnement GitHub `production`.

Après la réussite complète de `ci` pour un push sur `main`, `app-release` prépare une
release brouillon uniquement si la version n’existe pas déjà, y compris à l’état de
brouillon : un changement de l’app sans nouvelle version n’est pas reconstruit. Les builds et le tag
utilisent le commit exact validé par cette CI, même si `main` avance entre-temps.
Une CI en échec ou annulée et les CI de PR ne déclenchent aucun build de release.

Avant de préparer une release, `bun run check:versions` vérifie les versions app/Tauri/site
et les versions des workspaces dans les lockfiles. La distribution Linux est construite
sur Ubuntu 22.04 ; cette base fixe le minimum de compilation visé, sans garantir toutes
les distributions Linux.

Le bot peut aussi être lancé avec Docker Compose :

```bash
docker compose up -d --build
```

La connexion Discord optionnelle du bot officiel dispose d’une [procédure de configuration et de vérification](docs/discord-login.md). Elle est désactivée par défaut.

Le déploiement du bot reste manuel, depuis le projet Compose existant sur `main` :
vérifiez que l’arbre suivi est propre, puis lancez `git pull --ff-only origin main`
et confirmez la réussite de la CI pour la révision obtenue avant
`docker compose up -d --build bot`. Vérifiez ensuite `docker compose ps`, les logs
localement et une commande Discord avec diffusion dans un overlay ; `/health` seul
ne valide pas ce parcours. Préservez le `.env` local et le volume `bot-data` :
n’utilisez jamais `docker compose down -v` pour une mise à jour. Gardez les logs et
diagnostics privés. La [procédure détaillée](bot/README.md#production) couvre aussi
le retour à une version précédente et les sauvegardes SQLite.

Le bot lancé depuis
l’onglet Serveur utilise les sources et une version stable de Bun 1.4.5 ou plus récente ;
« Installer Bun » installe 1.4.5 si aucune version compatible n’est trouvée.

## Licence

Ce projet est sous licence MIT. Voir [LICENSE](LICENSE).

</details>

---

## Highlights

- Live Discord-to-screen overlay for connected friends.
- Images, GIFs, videos, audio, stickers, text and reactions.
- Custom placement, size, opacity, duration, sound and target screen.
- Settings for the name, the avatar and its glow, the caption, their colors and outlines, and the duration of each animation.
- Reusable overlay profiles that do not include Discord credentials. Two are built in: **Surprise effect** and **MemeOver Classic**. They are starting points: every setting can still be changed. The last three displays replaced by a profile are kept automatically.
- Local history and replay for recently displayed media.
- With Discord sign-in: see who is connected, resend a history item to one person and hide someone for you only.
- One-paste `memeover://setup` connection code from Discord.
- Automatic app updates through GitHub releases.
- Self-hosted server creator in the app's Server tab.
- Anonymous `/memeover secret` sends and `/memeover status` server information.
- Start on login in the tray.
- Discord video-backed GIF (gifv) playback.
- Windows, macOS and Linux builds.

## How It Works

1. Invite the MemeOver bot to your Discord server.
2. Press **Set up this server** in its welcome message, or run `/memeover setup` to register the server, or `/memeover setup #channel` to watch one channel.
3. In the **Dashboard** or setup wizard, open the **With Discord** tab and click **Continue with Discord** for the official bot, or paste the code from the bot in the **Setup code** tab.
4. Send media, text or reactions in a watched Discord channel.
5. The content appears as an overlay on connected screens.

In the **Overlay** tab, click **Test on my screen** to keep a sample on your desktop. It follows
your settings live, even before you save. If the overlay is closed, the button opens it. To see one
full playback with your saved settings, click the overlay status, then **Ghost Memo** or **Memo with
headphones**. Tests work without a bot and stay out of your history.

At the top of the **Overlay** tab, the preview spans the page when the window is at least 768 × 640
pixels. Scroll down to move it beside the settings, and scroll up again at the top to enlarge it. The
button in its heading does the same.

To adjust the overlay with your mouse, click **Edit** under the preview, or click an element of the
preview. Drag the media, avatar, name or caption to move it, and drag the yellow corner to resize it.
Arrow keys fine-tune its position. The element stays attached to the media: a caption placed below it
stays below, whether the media is landscape, portrait or square. Moving the media carries everything
around it. You can also lock an element, or keep the name and avatar together. **Test on my screen** and **Save** (Ctrl+S, or ⌘S on
Mac) are also in the editor, and saving keeps it open. Leaving the Overlay tab ends the test.

After **Continue with Discord**, approve access in your browser and click **Connect** next to a
configured server. Once connected, the dashboard sums up the connection on one line; **Change** reopens it. Refresh
the list after a server is set up. Sign out and back in to see new mutual servers or changes to
your permissions. The app keeps the official bot session on this device. It expires after thirty
days without activity. **Sign out** revokes this session and leaves the overlay’s saved connection
usable. You can remove the Discord authorization separately in Discord’s Authorized Apps.
[Details on session data](docs/discord-login.md#discord-sign-in-privacy).

With Discord sign-in and the official bot, the **Dashboard** lists the people connected to your
server. **Hide** keeps someone’s MemeOvers and reactions off your overlay only, without telling them.
In the history, **Send to…** plays an item on one person’s overlay, signed with your name. People
connected with a setup code are counted without a name and cannot receive a targeted send. If you
already use a code, you can sign in from the Dashboard without picking your server again. Your name
and avatar then become visible to the other people signed in with Discord on that server.

The desktop app uses the hosted bot by default. For self-hosting, turn on **Expert mode** in the
**Setup code** tab to enter the WebSocket URL, Server ID and token separately. Local history
appears below the connection; its options, hidden authors and **Launch at startup** are in the
**Settings** tab.

## Streaming with MemeOver

### Twitch (alpha, optional)

This experimental integration may change or be removed at any time.

The Twitch integration displays emotes, channel-point rewards, subs, raids and cheers on the
desktop overlay. It is off by default. Connect your account in **Stream**, then enable events.
`!meme <direct link>` shows media; `!say <text>` shows text when you enable that command.
Both commands default to moderators and the streamer. Chat deletions and timeouts remove the
affected content. Twitch events are not relayed to the browser source, so **Stream only** mode
does not display them. Twitch asks you to approve the connection in your browser using the code shown by MemeOver.

**Channel Points.** In **Stream → Twitch**, open your channel’s reward settings. Create an enabled custom reward with required viewer input and set its cost. In MemeOver, refresh the list, select the reward and enable Twitch events. Viewers can then redeem their points to display text or a supported direct media link. Display starts on redemption. Manage refunds on Twitch.

The app's **Stream** tab lists the known picture and sound problems, with a few ideas. It is in
beta: it may change or disappear at any time.

### Browser source

Off by default. Once enabled in the **Stream** tab, MemeOver serves a page on
`127.0.0.1` only (port 4466 by default, configurable). Copy the link and add a browser
source at your stream resolution in your streaming software, keeping it running while
hidden: memes show over any scene, game capture included. Depending on the software, their
sound can have its own mixer entry.

- The link carries the server token after the `#` (never sent to the local server):
  do not show it on stream and do not share your software's scene files, which may store it in
  clear text. If it leaks, have a server manager run `/memeover rotate`, paste the new code in
  the Dashboard, then copy the new link.
- With **Current settings**, the source follows display changes automatically. Replace an older source link once to enable this. Saved profiles and default settings keep their appearance. Replace the link after a connection change.
- Skipping a meme, clearing the queue, muting an author and your choice about anonymous memes
  also reach a loaded source within a couple of seconds, as long as MemeOver is running.
  Pause and removing a queued item affect the desktop only. The source reports its connection status, not playback.
  Skip stays available while a source is loaded, even when the desktop overlay is closed or
  empty. Repeated skips and queue clears keep their order; a suspended source that misses more
  than 64 actions discards its current and waiting memes.
- The **Stream** tab shows whether a source is connected, its link refused or its sound blocked.
  If the local server cannot start, MemeOver retries and says so on the desktop overlay.
- A source that is hidden but running still receives memes: they play out of sight, and their
  sound may stay audible depending on the software.
- Disabling the source or changing its port takes effect after restarting MemeOver.
- Closing MemeOver stops already loaded sources within a few seconds. They resume on their
  own once MemeOver serves the page again (copy the link again if the port changed).
- If your software opens before MemeOver, the page cannot load: once MemeOver is running,
  refresh the source.
- In **Stream**, choose **Desktop and stream** (the default) or **Stream only**. The latter
  immediately hides desktop media, text, reactions and sound while the source is enabled,
  even if it stops working. Deliberately disabling the source restores desktop playback
  without waiting for a restart; the choice is kept for its next activation. The desktop mute
  remains independent. Hidden content is discarded rather than replayed on return to the desktop.
  In this mode, history records nothing and Replay is disabled; the dashboard history says so.
- To avoid hearing memes twice, mute the desktop overlay from the **Stream** tab or the
  tray menu ("Mute overlay").
- The link remembers the size of the overlay's screen: text and borders keep the proportions
  they have on screen, whatever the source's resolution. Copy it again if you move the overlay
  to a screen of another size.
- The page needs a recent browser engine (Chromium 111, Safari 16.4 or equivalent): if it renders
  incompletely or stays empty, update your streaming software.

## Discord Commands

| Command | Permission | Description |
| --- | --- | --- |
| `/memeover setup [#channel]` | Manage Server | Register the server; omit channel to watch all channels |
| `/memeover token` | Everyone | Display credentials and setup code, visible only to you |
| `/memeover rotate` | Manage Server | Confirm, then regenerate the connection token and invalidate the previous one |
| `/memeover remove` | Manage Server | Confirm, then unregister the server from MemeOver |
| `/memeover bots enabled:<true\|false>` | Manage Server | Allow or mute messages and reactions from bots/apps |
| `/memeover secret [media] [url] [text]` | Everyone | Send an anonymous media item to connected overlays |
| `/memeover status` | Manage Server | Show configuration, watched channels, active overlays and uptime |
| `/memeover pause duration:<5m\|15m\|30m\|1h\|2h\|indefinite>` | Manage Server | Pause broadcasts; incoming events are dropped |
| `/memeover resume` | Manage Server | Resume broadcasts |
| `/memeover skip` | Everyone | Ask connected overlays to skip the current media (MemeOver 1.19+) |
| `/memeover invite` | Everyone | Post a card to add MemeOver to another server or get the app |
| `/memeover help` | Everyone | List available commands |

## Development

The [contribution guide](CONTRIBUTING.md#english) lists the first scenarios to verify with synthetic data.

The [product ideas](docs/feature-ideas.md) remain outside the implementation scope until explicitly requested.

### Prerequisites

- [Bun](https://bun.sh/) 1.4.5+ (CI and Docker use 1.4.5; the app checks this minimum for the local bot)
- [Rust](https://www.rust-lang.org/) 1.94+

### Install

```bash
bun install
```

### Local Configuration

For `bun run dev:bot`, copy `bot/.env.example` to `bot/.env`, then fill in:
For Docker Compose, use a `.env` at the repository root.

```env
DISCORD_TOKEN=your_bot_token
DISCORD_CLIENT_ID=your_application_id
```

In the Discord Developer Portal, also enable `Bot > Privileged Gateway Intents > Message Content Intent`.
Without this intent, Discord rejects the connection with `Used disallowed intents`.

Optional variables:

```env
WS_PORT=3001
PUBLIC_WS_URL=wss://bot.memeover.app/ws
LOGTAIL_TOKEN=
METRICS_TOKEN=
GIF_VIDEO_LOOKUP=true
RESIZED_IMAGES=true
PUBLIC_BOT_CLIENT_ID=
```

`PUBLIC_WS_URL` is embedded in setup codes generated by the bot. For the website,
`PUBLIC_BOT_CLIENT_ID` builds the bot invite links.
`RESIZED_IMAGES=false` makes every overlay load original images instead of the copies resized by
Discord, without an app update.

For an imgur or GIPHY GIF link posted in Discord, the bot asks the site hosting it and sends its
MP4 version when that is much lighter. `GIF_VIDEO_LOOKUP=false` turns these requests off.

### Useful Scripts

```bash
bun run dev:app       # Tauri desktop app
bun run dev:bot       # Discord bot + WebSocket server
bun run dev:site      # Astro website
bun run lint          # Biome lint, read-only
bun run check         # Biome check, read-only
bun run check:fix     # Biome check with fixes
bun run typecheck     # TypeScript bot/app/shared/ui
bun run test          # Targeted Bun tests
```

## Project Structure

```text
app/          Tauri desktop app
bot/          Discord bot and realtime server
shared/       Shared protocol types, schemas and constants
packages/ui/  Shared UI components
site/         Astro website
```

## Deployment

GitHub Actions checks the project, prepares app releases and deploys the site:

- [CI](.github/workflows/ci.yml)
- [App release](.github/workflows/app-release.yml)
- [Site deploy](.github/workflows/site-deploy.yml)
- [Site refresh after an app release](.github/workflows/site-refresh.yml)

CI checks formatting, types and fast tests for every PR. It builds the app and site
and runs longer tests according to the changed files. Configure the aggregate `status`
check, including the bot Docker build, as required before merging. The validation Docker
build does not publish an image. External and Dependabot PRs run CI only, without
Cloudflare previews or deployments. Previews are limited to PRs within this repository.
On `main`, `bot-image` publishes the GHCR image only after `status` succeeds.
Ubuntu CI runners use 24.04 and JavaScript actions use Node 24.

Publishing an `app-v*` release automatically builds and deploys the site from `main`,
with the version in the run name. Creating a release draft does not trigger this refresh.
Deployment waits for manual approval if required reviewers are configured on the
GitHub `production` environment.

After `ci` fully succeeds for a push to `main`, `app-release` prepares a draft release
only if the version does not already exist, including as a draft: an app change without
a new version is not rebuilt. Builds and the tag use the exact commit
validated by that CI, even if `main` advances in the meantime. Failed or cancelled CI
runs and pull request CI runs do not trigger release builds.

Before preparing a release, `bun run check:versions` checks app/Tauri/site versions and
workspace versions in the lockfiles. Linux releases are built on Ubuntu 22.04; this fixes
the intended build baseline without guaranteeing support for every Linux distribution.

The bot can also run with Docker Compose:

```bash
docker compose up -d --build
```

The official bot’s optional Discord sign-in is disabled by default. See the [configuration and verification guide](docs/discord-login.md#discord-sign-in-privacy).

Bot deployment stays manual, from the existing Compose project on `main`: confirm the
tracked working tree is clean, run `git pull --ff-only origin main`, and verify CI
succeeded for the resulting revision before `docker compose up -d --build bot`.
Then check `docker compose ps`, inspect logs locally, and test a Discord command with
media delivery to an overlay; `/health` alone does not validate that journey. Preserve
the local `.env` and `bot-data` volume: never use `docker compose down -v` for an update.
Keep logs and diagnostics private. The [detailed procedure](bot/README.md#production)
also covers reverting to a previous revision and SQLite backups.

The Server tab runs the bot
from source with a stable Bun 1.4.5 or newer; "Install Bun" installs 1.4.5 when no
compatible version is found.

## License

MemeOver is licensed under the MIT License. See [LICENSE](LICENSE).
