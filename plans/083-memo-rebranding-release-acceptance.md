# 083 · Préparer la sortie de l’identité Memo

**Direction visuelle adoptée le 4 décembre 2026.** La [décision Memo](../docs/adr/0001-memo-rebranding.md) sert de référence. L’acceptation de la version de sortie reste ouverte.

## Révisions de référence

- **Version livrée à comparer** `app-v1.15.1`, base `fa3099de699a`. La base propose déjà une carte de connexion, l’historique, les parcours Discord et par code, les réglages Overlay, les profils et la source navigateur.
- **Version candidate** `feat/memo-dashboard-milestone`. Associer les résultats d’acceptation au commit testé dans la PR.
- **Versions candidates** App et site `1.16.0`, bot `1.7.2`, packages internes `@memeover/shared` et `@memeover/ui` `1.1.0`.

## Périmètre de la version candidate

- **Site.** La [démonstration](../site/src/components/overlay-preview.astro) montre Memo fantôme avec « Bouh ! » et conserve les exemples de message et de réaction.
- **Overlay.** L’[Atelier](../app/src/windows/settings/components/overlay-form/sections/preview-dock.tsx) suit le brouillon. [Tester sur mon écran](../app/src/windows/settings/components/overlay-form/sections/overlay-samples.tsx) utilise les réglages enregistrés et joue uniquement sur le bureau, sans ajouter les échantillons à l’historique.
- **Parité.** Un média expiré reste sélectionnable pour masquer son auteur et ne peut pas être rejoué. Depuis le champ de code de connexion, Tab mène au bouton de sauvegarde dès que le code est valide.

## Acceptation de la version candidate

| Parcours | Preuve attendue |
| --- | --- |
| Mise à jour et persistance | Partir d’une installation de test en `1.15.1` avec un serveur enregistré, un historique et un profil personnalisé. Installer la version candidate et vérifier la reprise de la connexion et des préférences, l’application du profil, l’enregistrement puis la réouverture. |
| Fenêtres natives | Sur macOS et Windows, ouvrir les cinq routes dans le build Tauri. Vérifier les icônes système, le redimensionnement, l’accès à l’enregistrement, le clavier et le retour de focus dans une fenêtre étroite. Suivre la procédure de [smoke test natif](../test/browser/README.md#native-desktop-smoke-test). |
| Connexion | Vérifier le retour Discord vers l’app avec un compte et un bot de test comme au [plan 081](081-app-discord-login-and-server-picker.md), puis la connexion classique par code. Préciser dans le compte rendu quels parcours ont utilisé une intégration réelle. |
| Lecture et OBS | Avec une vraie source navigateur dans OBS, comparer le bureau et la scène sur un média, un message et une réaction. Vérifier qu’un lien Réglages actuels suit la modification et qu’un lien de profil garde son apparence. En Stream uniquement, fermer OBS et vérifier que le bureau reste silencieux jusqu’à la désactivation de la source. |
| App et site bilingues | Utiliser les [tests navigateur](../test/browser/README.md#regression-suite) sur le build. Vérifier Club, Bobine et Atelier en FR/EN, le clair/sombre et la réduction des animations. Vérifier l’accueil et la démonstration du site dans les deux langues sur mobile et sur ordinateur. |

Consigner les scénarios reproduits, le système, le résultat et les écarts restants. Utiliser des données fictives dans les captures et masquer les codes et liens complets de source navigateur. Préparer ensuite les versions, les notes et les contrôles selon la [procédure de PR](../.agents/skills/prepare-pr/SKILL.md) et la [procédure de release desktop](../.agents/skills/release/SKILL.md).

Pour une revue à froid, partir de la comparaison des deux révisions et du tableau d’acceptation. Pour chaque anomalie, indiquer ce que l’utilisateur voit, comment le reproduire et si le même problème existe dans `1.15.1`.
