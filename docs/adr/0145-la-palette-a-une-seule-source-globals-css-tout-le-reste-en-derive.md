# ADR-0145 — La palette a une seule source, `globals.css` ; tout ce qui ne lit pas le CSS en dérive par génération

- **Statut** : Accepté le 2026-12-16 par le porteur (« je veux réduire ce coût au max. fais un ticket et implémente
  tout », après le relevé du coût d'un changement de palette)
- **Date** : 2026-12-16
- **Tickets** : [TCK-3092](../backlog/tickets/doing/TCK-3092-la-palette-a-une-seule-source.md)
- **Amende** : [`docs/design-guidelines.md`](../design-guidelines.md) § « Palette de couleurs ». La phrase
  *« Changer la palette demain = modifier `globals.css`, rien d'autre »* y était écrite, mais rien ne la rendait
  vraie.

## Contexte

Le porteur a demandé ce que coûterait un changement du jeu de couleurs. Relevé du 2026-12-16 sur `dev@26f44ac6e`.
L'interface suit bien les jetons : hors des maquettes, aucune classe `bg-[#…]` et aucune palette Tailwind brute
dans le code des composants. Mais **la palette existe aussi ailleurs, en copies écrites à la main** :

- Ce que le navigateur reçoit sans feuille de style : `manifest.ts` (`theme_color`, `background_color`), la page
  hors ligne du service worker (styles en ligne), l'image de partage (le moteur ne lit pas les variables CSS), les
  icônes du site (`icon.svg`, `apple-icon.png`, `favicon.ico`, `public/icons/*.png`, ces derniers rendus par
  Playwright au TCK-583).
- Les tables de contraste des tests : `src/test/contraste-wcag.ts` recopie à dessein les deux blocs (jsdom ne
  charge aucune feuille), et une dizaine d'autres tests figent des valeurs ou des messages qui les contiennent.
- La documentation : les tableaux de `design-guidelines.md`, dont le tableau des couleurs sémantiques était
  **déjà faux** (`--destructive` y figurait en `oklch`, alors que `globals.css` porte `#b70110` depuis TCK-480),
  plus les deux `CLAUDE.md` et le README du front.

Un changement de palette demandait donc environ une journée. Le travail d'accessibilité, lui, se mesure seul.
L'essentiel du coût allait aux recopies et à leur chasse.

## Décision

**1. Les deux blocs de jetons de `src/app/globals.css` sont la seule source des couleurs** : le premier `:root {`
(clair) et `.dark {` (la surface sombre locale, TCK-452). **Leurs déclarations restent littérales**
(`--primary: #a85332;`) : sept gardes racine (`scripts/lib/contraste.mjs`, `check-chart-contrast`,
`check-heritage-encre`…) et plusieurs tests lisent `--nom: #hex;` et rendent `null` sur un `var(--…)`. Réécrire
les alias (`--ring`, `--sidebar-*`, `--chart-1`) en références les ferait mesurer du vide, sans rougir.

**2. Ce qui ne peut pas lire le CSS lit un module ENGENDRÉ**, `takussan-web/src/lib/palette-de-la-charte.ts`
(`PALETTE_CLAIRE`, `PALETTE_SOMBRE`). C'est un module TypeScript, pas une lecture de fichier à l'exécution :
l'image *standalone* ne porte pas `globals.css`. Le manifeste, le service worker, l'image de partage et les tables
de contraste des tests l'importent. Un pseudo-jeton de test (`fond-contour`, `controle-vide`…) est une
**référence** à un jeton, jamais une valeur.

**3. Les icônes du site sont engendrées** depuis la même source et le tracé de `SymboleTakussan` : tuile en
`--foreground`, rayons en `--primary`, toit et horizon en `--background`. `icon.svg` est vérifié au caractère près ;
les PNG et l'ICO le sont par des pixels échantillonnés, parce que libvips ne rend pas les mêmes octets sur macOS
et sur le runner Linux.

**4. Les valeurs de la documentation sont engendrées** entre marqueurs dans `design-guidelines.md` : la table des
valeurs, et celle des séries de graphiques avec ses rapports de contraste calculés. Les tableaux écrits à la main
gardent les rôles et les noms de jetons, plus aucune valeur.

**5. Une commande régénère tout** : `cd takussan-web && npm run gen:palette`. Changer la palette tient alors en
deux temps : éditer les valeurs de `globals.css`, lancer la commande. Le commit contient `globals.css` et des
fichiers engendrés, rien d'autre.

**6. Aucune valeur de la palette ne s'écrit dans le code**, hors des deux blocs sources (le reste de `globals.css`
compris : une ombre en `rgba(…)` y est une copie comme une autre), du module engendré et des maquettes du
playground (qui figent une référence de fidélité, ADR-0106). La garde lit le code et ignore les commentaires.
Un commentaire qui cite une valeur est un relevé daté, et `npm run gen:palette -- --report` liste ceux qui
citent la palette courante.

## Conséquences

- **Positives.** Un changement de palette est un commit de `globals.css` plus des fichiers engendrés. Les tests
  qui rougissent alors portent un verdict de contraste, jamais un `expected '#a85332'`. La documentation ne peut
  plus mentir sur une valeur.
- **Coûts.** Un module, des icônes et deux blocs de doc engendrés, plus leurs vérifications. Le générateur
  rasterise avec `sharp` (déjà une dépendance du front).
- **Interdits.** Recopier une valeur de la palette dans le code, un test compris. Écrire un alias de jeton en
  `var(--…)` dans les deux blocs sources tant que les gardes racine lisent des littéraux.
- **Ce que ça ne règle pas.** Les rapports de contraste cités dans les commentaires (« 5,32:1 ») restent des
  relevés datés, qu'une nouvelle palette périme sans rien faire rougir. Les PDF de l'API (gris et indigo
  génériques) ne suivent pas la charte aujourd'hui, ni ne la recopient : ils ne coûtent rien de plus à un
  changement de palette.

## Application

- Source : `takussan-web/src/app/globals.css`. Lecteur et rendus purs : `takussan-web/scripts/palette/palette.mjs`.
  Générateur : `takussan-web/scripts/gen-palette.mjs` (`npm run gen:palette`).
- Vérification du module, des icônes et de l'absence de copie : `takussan-web/src/lib/__tests__/palette-de-la-charte.test.ts`,
  dans la suite du front.
- Vérification des blocs de la documentation : `scripts/check-palette-documentee.mjs`, dans Repo CI (la doc est
  hors du périmètre attesté de Web CI).
