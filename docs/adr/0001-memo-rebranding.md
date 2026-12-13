# ADR 0001 · Identité de MemeOver avec Memo

**Décision adoptée le 4 décembre 2026.** La direction visuelle est figée pour la première sortie de cette identité.

## Contexte

MemeOver a besoin d’une identité reconnaissable dans la fenêtre de réglages, dans les icônes de l’application et sur le site bilingue. Le tableau de bord sert à retrouver sa connexion et son historique. L’onglet Overlay sert à régler l’affichage tout en voyant le résultat. Le site présente le produit et donne un aperçu interactif.

## Décision

- **Marque.** Le produit s’appelle **MemeOver** et sa mascotte s’appelle **Memo**. Le Double regard classique sans bouche sert de référence aux [sources de marque](../../assets/brand/double-regard/), dont le [logo](../../assets/brand/double-regard/logo-texte.svg) et l’[icône](../../assets/brand/double-regard/icone-app.svg). Le fantôme de la démonstration est une expression ponctuelle de la mascotte.
- **App.** Le violet d’Album donne le ton à la fenêtre de réglages. Le tableau de bord associe [Club](../../app/src/windows/settings/components/setup-form/setup-form.tsx), avec Memo en pose fixe près de la connexion, et la [Bobine classique](../../app/src/windows/settings/components/history/history-reel.tsx) pour l’historique. Les paramètres généraux reprennent la présentation du [Registre](../../app/src/windows/settings/pages/settings.tsx).
- **Overlay.** La composition [Atelier](../../app/src/windows/settings/components/overlay-form/overlay-form.tsx) place l’aperçu à gauche et les réglages à droite, avec Placement ouvert à la première visite. En fenêtre étroite, l’aperçu reste accessible dans un [dock flottant](../../app/src/windows/settings/components/overlay-form/sections/preview-dock.tsx).
- **Site.** L’accueil affiche le nom **MemeOver** dans les deux langues. Il conserve la phrase française « Envoyez des mèmes sur l’écran de vos amis, en direct depuis Discord. ». La démonstration fait apparaître Memo fantôme avec « Bouh ! » au clic et propose aussi les exemples de message et de réaction. Les textes du site évitent les tirets cadratins.

## Conséquences

Les corrections avant sortie répondent à un écart observé, à un problème d’accessibilité ou à un défaut de cohérence entre les surfaces. Les nouvelles variantes visuelles et idées de présentation pourront être reprises après cette sortie. Les comportements de référence et les validations de livraison sont décrits dans le [contexte produit](../../CONTEXT.md), les [tests navigateur](../../test/browser/README.md) et la [procédure de release desktop](../../.agents/skills/release/SKILL.md).
