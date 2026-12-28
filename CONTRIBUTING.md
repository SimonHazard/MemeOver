# Contribuer à MemeOver · Contributing to MemeOver

[Français](#français) · [English](#english) · [Commandes / Commands](#commandes--commands)

## Français

Clonez votre fork et créez une branche depuis la base de votre PR. Utilisez la version de Bun indiquée dans
`packageManager` à la racine, puis lancez les [commandes communes](#commandes--commands). Les scénarios
ci-dessous utilisent des données fictives et ne demandent ni compte Discord ni OBS.

- **Site.** Ouvrez `/fr/` et `/` dans l’aperçu du site construit. Activez au clavier **Envoyer Memo** et
  **Send Memo**. Vérifiez que l’aperçu affiche puis retire l’exemple.
- **App, overlay et source navigateur.** Suivez les [prérequis Playwright](test/browser/README.md).
  Le scénario Réglages modifie un curseur au clavier et vérifie que la valeur survit au
  rechargement. Le scénario de parité affiche le même exemple dans l’overlay et la source navigateur avec les
  API natives simulées.
- **Bot.** Le test d’admission accepte un événement fictif dans un salon surveillé et le refuse dans un salon
  non surveillé.

Pour une modification d’interface, comparez le même état avant et après sur la surface touchée. Vérifiez les
textes en français et en anglais, la navigation au clavier et la visibilité du focus. Pour une boîte de
dialogue, vérifiez aussi où revient le focus à la fermeture. Consultez le [contexte produit](CONTEXT.md) pour
les différences entre bureau et source navigateur.

Chaque PR monte les versions par rapport à sa branche cible, sauf si elle ne touche que `site/` ou ne fait que
ranger le journal après une publication. Appliquez par produit le niveau le plus élevé du changement.
Documentation, tests, outillage et correctifs demandent un patch, une fonctionnalité compatible un minor et
une rupture un major avec migration. L’app et le site partagent leur version. Un changement transversal à tout
le dépôt monte aussi la version du bot. Suivez la
[procédure de synchronisation](.agents/skills/prepare-pr/SKILL.md#versions) et lancez `bun run check:versions`.

Dans la PR, indiquez la base, le SHA testé et ce qui a été réellement exercé. Pour un parcours qui exige un
bot de test, OBS ou un autre système, indiquez le scénario restant et demandez aux mainteneurs de le relayer
si vous ne pouvez pas le faire. Un essai en [fenêtre native](test/browser/README.md#native-desktop-smoke-test)
demande Rust, les dépendances système de Tauri et une session graphique. Masquez les codes de configuration,
les liens complets de source navigateur et les identifiants réels dans les captures et rapports.

## English

Clone your fork and branch from your PR’s base. Use the Bun version in the root `packageManager` field, then
run the [shared commands](#commandes--commands). The examples below use synthetic data and require neither a
Discord account nor OBS.

- **Site.** Open `/` and `/fr/` in the built site preview. Use the keyboard to activate **Send Memo** and
  **Envoyer Memo**. Check that the demo shows and dismisses the sample.
- **App, overlay, and browser source.** Follow the [Playwright prerequisites](test/browser/README.md).
  The settings scenario changes a slider with the keyboard and checks that its value
  survives a reload. The parity scenario displays the same sample in both players with mocked native APIs.
- **Bot.** The admission test accepts a synthetic event in a watched channel and rejects one in an unwatched
  channel.

For a UI change, compare the same state before and after on the affected surface. Check English and French
copy, keyboard navigation, and visible focus. When a dialog closes, check where focus returns. See the
[product context](CONTEXT.md) for how desktop and browser source behavior differs.

Every PR bumps versions relative to its target branch, except one that only touches `site/` or only files the
changelog after a release. Use the highest impact per product. Docs, tests, tooling, and fixes take a patch, a
compatible feature takes a minor, and a breaking change takes a major with migration instructions. The app and
site share a version. Repository-wide changes also bump the bot. Follow the
[version synchronization procedure](.agents/skills/prepare-pr/SKILL.md#versions) and run `bun run check:versions`.

In the PR, give the base, tested SHA, and what you exercised. For a scenario that needs a test bot, OBS, or
another OS, record what remains and ask a maintainer to pick it up if you cannot run it. A
[native window check](test/browser/README.md#native-desktop-smoke-test) requires Rust, Tauri’s system dependencies, and a
graphical session. Redact setup codes, full browser-source links, and real account identifiers from
screenshots and reports.

## Commandes / Commands

```sh
bun install --frozen-lockfile
bun run verify
```

Pour les tests navigateur, activez le mode production de la CI. / Run browser tests in CI production mode.

- Bash / Zsh · `export BROWSER_PRODUCTION=1`
- PowerShell · `$env:BROWSER_PRODUCTION = "1"`

| Surface | Commandes / Commands |
| --- | --- |
| Site ([Node.js 22.23.4+](https://nodejs.org/)) | `bun run --cwd site check`, `bun run build:site`, `bun run --cwd site preview` |
| WebKit | `bun run playwright install webkit` · Linux `bun run playwright install --with-deps webkit` |
| App · Réglages / Settings | `bun run test:browser --project=webkit test/browser/settings.spec.ts` |
| Overlay · Source navigateur / Browser source | `bun run test:browser --project=webkit test/browser/overlay-parity.spec.ts` |
| Bot | `bun test ./bot/src/media/admission.test.ts` |
