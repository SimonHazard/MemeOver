# 086 · Personnaliser le pseudo, l’avatar et les animations

Base `1fa5874c`. Livré dans l’app 1.23.0 (#180).

## Périmètre

- Taille, couleur, contour et capitales du pseudo, anneau et halo de l’avatar.
- Type, durée et taille de départ de l’entrée, durée de la sortie.
- Mêmes réglages pour les messages, les sons, les stickers et la page de streaming.

## Acceptation

- [x] Migration v20 → v21 couverte par `app/src/shared/settings.test.ts`.
- [x] Parité entre l’aperçu et l’overlay dans Chrome et WebKit.
- [ ] Dans OBS sous Windows, ouvrir un lien copié depuis la version 1.22 et vérifier qu’il garde son apparence après un redémarrage d’OBS.
- [x] Libellés français à la largeur minimale de la fenêtre.

## Hors périmètre

Les polices importées et les animations par type de média.
