# 085 · Garder l’affichage remplacé par un profil

Base `d357431b`. Livré dans l’app 1.24.0 (#182).

## Périmètre

- Appliquer un profil copie d’abord l’affichage en cours dans les sauvegardes automatiques.
- Garder les trois dernières et les restaurer en un clic.
- Ne rien copier quand un profil contient déjà cet affichage.

## Acceptation

- [x] Tests de `app/src/shared/profiles.test.ts` sur la rotation et les doublons.
- [x] Scénario navigateur : appliquer, restaurer, relancer l’app.
- [x] `bun run verify` et build de l’app.
