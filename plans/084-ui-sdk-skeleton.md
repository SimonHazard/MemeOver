# Primitives ui-sdk et chargement Skeleton

Les premières comparaisons de rendu ont été faites sur `cb6b248`. La branche de livraison repart de `origin/main` à `ae67052` avec Tauri 2.13 et Bun 1.4.5.

Les primitives interactives de `packages/ui` utilisent ui-sdk avec le thème MemeOver. Les placeholders de chargement restent un composant Tailwind local (`Skeleton`), et les notifications continuent d’utiliser Sonner.

| Lot | Périmètre |
| --- | --- |
| Contrôles de formulaire | Sélecteurs, curseurs, interrupteurs et groupes d’options, avec les raccourcis et les garanties de sauvegarde existants. |
| Dialogues et onglets | Dialogues, confirmations, infobulles et onglets, avec le placement des panneaux, le focus et la navigation existants. |
| Primitives partagées | Accordéons, avatars, boutons, badges, barres de progression, régions défilantes et séparateurs. |
| Intégration | Conserver le composant local `Skeleton` en Tailwind pur, supprimer les dépendances et la configuration shadcn et comparer les sorties sur la même base. |

## Acceptation

- Les builds app et site ainsi que `bun run verify` réussissent.
- Les scénarios Chrome et WebKit valident le clavier, les sauvegardes, les dialogues, le français à largeur minimale, les notifications et la parité entre l’overlay et la source navigateur.
- Le rendu des contrôles et des placeholders dans les mêmes états est comparé à `cb6b248`.
- Le smoke test natif vérifie l’ouverture des réglages et de l’overlay. Consigner séparément les vérifications faites dans de vraies applications de streaming.

## Comparaisons sur la base initiale

- Installation Bun verrouillée, `bun run verify`, build Vite, build Astro et diagnostics Astro validés.
- Les 394 scénarios de production applicables passent dans Chrome et WebKit. Le cas interrompu au démarrage de Chrome a été rejoué en série avec les deux vérifications CSP. Les 18 exclusions correspondent à la configuration de production et aux différences de navigateur.
- Les 26 scénarios du banc de développement passent dans Chrome et WebKit.
- Les 17 états comparés par moteur couvrent les réglages en français à 390 px en clair et sombre, le chargement, le sélecteur, l’accordéon et les dialogues. Après stabilisation des panneaux, les écarts de capture restent localisés au surlignage et au placement des contrôles. Les deux états de chargement conservent leurs couleurs et dimensions.
- Le smoke test macOS ouvre les réglages et l’overlay dans Tauri. La source navigateur est exercée avec un flux simulé et la politique CSP de l’app. La validation sur Windows, Linux et OBS en direct reste à faire lors d’une recette multiplateforme.
- Le lockfile contient 157 entrées de moins. Par rapport à la référence, la somme des ressources JavaScript gzip passe de 473,1 à 507,4 Kio et celle des styles de 23,9 à 23,2 Kio.
- Le délai initial des infobulles est conservé. Lors du survol successif de plusieurs commandes, ui-sdk garde l’ouverture immédiate pendant 400 ms après fermeture, contre 100 ms sur la base.

## Validation sur la base de livraison

- Bun 1.4.5 installe le lockfile sans modification. `bun run verify`, le build de l’app, le build Astro et `astro check` réussissent. Le smoke test Tauri macOS ouvre les réglages et trouve la fenêtre de l’overlay.
- À version égale, les builds Astro de la base et de la branche ont les mêmes fichiers et les mêmes ressources. Seuls les deux changelogs diffèrent après neutralisation des identifiants générés par Astro.
- Le lockfile passe de 1 187 à 1 030 entrées. La somme des fichiers JavaScript générés passe de 472,7 à 507,2 Kio gzip. Celle des styles passe de 23,9 à 23,4 Kio gzip.
- La fermeture rapide des dialogues, les trois notifications de connexion, la file à 904 px et à 390 px, les toasts en bas à droite et les premières et dernières options du sélecteur ont des scénarios de régression dédiés.
