# Mesures desktop du 21 décembre 2026

Comparaison locale de MemeOver 1.17.15 entre `208c099` et le travail non commité sur `perf/desktop-idle`. Bun 1.4.5, macOS arm64, Tauri 2.13.0.

## Mémoire au repos

Un lancement par version avec `--autostart`, puis deux ouvertures par lancement d’une seconde instance et deux fermetures natives WebDriver. L’identifiant de test est isolé. Le pilote attend le montage de l’overlay puis celui de la navigation des réglages. Chaque relevé suit six secondes de repos. La fermeture attend en plus le retour de WebDriver, qui prend deux secondes sur la base car la fenêtre reste présente.

Le binaire debug `native-e2e` embarque le frontend de production. Les deux builds utilisent le même correctif de test pour charger `overlay.html` depuis le binaire au lieu de contacter Vite. Les mesures initiales sans serveur Vite ont été exclues. Le watcher de niveau de fenêtre est réservé à la release.

RSS en Mio d’après `ps`. Les colonnes WebContent regroupent les processus de rendu. La somme inclut aussi le processus hôte et les processus WebKit GPU et réseau apparus au lancement. Elle peut compter plusieurs fois les pages partagées. Ce relevé sans compte connecté ne mesure ni la mémoire privée ni le coût d’une session Discord ou OBS.

| État | WebViews avant → après | Hôte avant → après | WebContent avant → après | Somme avant → après |
|---|---:|---:|---:|---:|
| Démarrage silencieux | 2 → 1 | 123,9 → 115,0 | 149,8 → 57,5 | 329,0 → 217,5 |
| Ouverture 1 | 2 → 2 | 124,0 → 121,0 | 151,5 → 146,1 | 332,9 → 325,6 |
| Fermeture 1 | 2 → 1 | 124,2 → 121,6 | 151,5 → 57,3 | 333,2 → 234,1 |
| Ouverture 2 | 2 → 2 | 124,4 → 124,5 | 151,7 → 146,3 | 333,6 → 329,8 |
| Fermeture 2 | 2 → 1 | 124,3 → 124,5 | 151,7 → 57,2 | 333,6 → 237,8 |

## Bundles

Mesures en octets après `bun run --cwd app build`. Les totaux initiaux additionnent le script, les modules préchargés et les feuilles de style du HTML. Les routes différées en sont exclues. Chaque page charge ses dépendances dans sa propre WebView. Un module partagé ne compte qu’une fois dans les fichiers distribués.

| Entrée | JS avant → après | JS gzip avant → après | CSS avant → après |
|---|---:|---:|---:|
| index.html | 973 421 → 962 022 | 313 957 → 309 040 | 127 547 → 129 079 |
| overlay.html | 785 762 → 656 307 | 250 744 → 208 587 | 108 206 → 109 738 |
| browser-source.html | 743 925 → 601 880 | 239 295 → 191 548 | 108 206 → 109 738 |

Le graphe Rolldown initial contenait Motion DOM, Framer Motion et Motion Utils dans les deux lecteurs. Les trois modules restent dans les réglages. Les traductions complètes FR et EN sont toujours partagées. La source conserve le composant de notifications commun, même si les notifications y sont désactivées. React DOM, la validation Zod et les composants d’avatar ont des usages actifs.

Lors de la reconstruction de contrôle, le total JS de tous les chunks, routes différées comprises, passe de 1 602 954 à 1 606 749 octets (+0,24 %). Les empreintes de fichiers peuvent faire varier les sommes de quelques octets entre deux builds.

### Chunks initiaux par page

Reconstruction de contrôle, empreintes retirées. Une ligne vide d’un côté signale un changement de découpage.

| Chunk | Pages avant | Octets avant | Pages après | Octets après |
|---|---|---:|---|---:|
| AnimatePresence.js | browser-source, overlay | 4972 |  | — |
| App.css | index, browser-source, overlay | 108206 | index, browser-source, overlay | 109738 |
| App.js | index, browser-source, overlay | 688103 | index, browser-source, overlay | 549259 |
| OverlayStage.js | browser-source, overlay | 28452 | browser-source, overlay | 30177 |
| avatar.js | browser-source, overlay | 2873 | browser-source, overlay | 2873 |
| browser-source (entrée JS) | browser-source | 7501 | browser-source | 7489 |
| browser-source.js |  | — | browser-source, overlay | 4928 |
| connection-notification-toast.js | browser-source, overlay | 835 | browser-source, overlay | 840 |
| dist-js.js |  | — | overlay | 102 |
| history.js |  | — | overlay | 1089 |
| index (entrée JS) | index | 246231 | index | 379151 |
| inline-style.js | browser-source, overlay | 114 | browser-source, overlay | 114 |
| main.css | index | 19341 | index | 19341 |
| nb-card.js | browser-source | 370 | browser-source | 370 |
| nb-classes.js | index, browser-source | 7528 | index, browser-source | 2502 |
| oauth.js | overlay | 6676 | overlay | 6671 |
| overlay (entrée JS) | overlay | 19306 | overlay | 19603 |
| platform-events.js | browser-source, overlay | 114 | browser-source, overlay | 114 |
| rolldown-runtime.js | index, browser-source, overlay | 779 | index, browser-source, overlay | 779 |
| stream-controls.js |  | — | overlay | 2909 |
| text-bubble.js | browser-source, overlay | 1534 | browser-source, overlay | 1534 |
| use-language-sync.js | index, overlay | 30778 | index, overlay | 30331 |
| useTauriEvent.js | overlay | 893 | overlay | 893 |
| useUpdater.js |  | — | overlay | 3607 |
| users.js | browser-source, overlay | 333 | browser-source, overlay | 333 |
| volume-2.js | browser-source | 417 | browser-source | 417 |
| ws-url.js |  | — | browser-source, overlay | 151 |

## CPU et tests

Sur la page de test de production `/test/browser/overlay.html?reactions`, Chrome affiche les six préréglages en même temps. Le protocole DevTools mesure le delta de `Performance.getMetrics().TaskDuration` sur 1,2 seconde après apparition des éléments. Les cinq relevés en millisecondes donnent 8, 3, 5, 4, 6 sur la base et 6, 3, 3, 3, 3 après optimisation. La première série de développement donnait des médianes de 5 et 4 ms. Ce test court ne mesure ni les allocations initiales, ni le GC isolé, ni le GPU. Les courbes des réactions à plusieurs axes sont échantillonnées entre leurs points clés.

Le CPU instantané de l’hôte à la deuxième fermeture reste à 0,1 % dans les deux cas. Aucun gain CPU global au repos n’est démontré. Lorsque la source est désactivée, le watchdog évite désormais 120 vérifications par heure. En production, la surveillance native conserve sa cadence de deux secondes. Sur macOS elle lit le niveau et le comportement de la fenêtre avant de les modifier. La fenêtre reste disponible pour la capture. Le client WebSocket reste nécessaire en mode Stream only pour les états de session et les notifications.

- `bun run verify` réussit avec 1 002 tests. Le build frontend, les contrôles Cargo debug et release et les 51 tests Rust passent.
- Playwright en mode production sur Chrome et WebKit donne 364 réussites et deux scénarios d’autoplay réservés à Chrome. Les tests emploient des serveurs simulés. Le port local de test était 1437 car le port habituel était occupé.
- Le test natif macOS vérifie le montage de l’overlay et la fermeture des réglages. Une session complémentaire confirme la restitution d’un nombre de membres simulé, la confirmation au-delà de 1,5 s en présence de modifications et la fermeture après abandon.
- Restent à vérifier sur machine physique les menus du tray, la présence dans le Dock, les Spaces, les changements d’écran, WebView2 et la capture OBS. Les intégrations Discord, Twitch et l’installation d’une mise à jour demandent des essais réels.
