---
id: TCK-3092
title: "La palette a une seule source : changer les couleurs, c'est éditer `globals.css` et lancer une commande"
status: doing
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-16
updated: 2026-12-16
depends_on: []
blocks: []
spec_refs:
  features:
    - docs/design-guidelines.md
    - docs/features.md#12-recherche--découverte-publique
    - docs/features.md#213-référencement--contenu-public
tags: [front, design-system, jetons, palette, pwa, icones, garde, porteur]
---

## Objectif utilisateur

Le porteur change le jeu de couleurs de l'application en éditant les valeurs de `globals.css` puis en lançant une
seule commande. Le commit ne contient rien d'autre que la source et des fichiers engendrés.

## Contrat de données

Aucun endpoint. La source est constituée des deux blocs de jetons de `takussan-web/src/app/globals.css` (premier
`:root {` et `.dark {`) ; la décision est [ADR-0145](../../../adr/0145-la-palette-a-une-seule-source-globals-css-tout-le-reste-en-derive.md).

## Direction UX / Artistique

Aucun changement visible : avec la palette inchangée, la sortie du manifeste et du service worker est identique,
l'image de partage et les icônes rendent les mêmes couleurs.

## Contraintes strictes (métier)

- Les déclarations des deux blocs sources restent littérales (`--x: #hex;`) : les gardes racine les lisent ainsi
  (ADR-0145 § 1).
- Aucune lecture de `globals.css` à l'exécution dans le code servi : l'image *standalone* ne la porte pas.
- Une valeur figée dans un test devient une relation (`= PALETTE_CLAIRE.primary`, `= JETONS_CLAIR.background`) ; un
  test de contraste continue de juger contre son seuil.
- Les maquettes du playground restent hors périmètre de la garde (référence de fidélité, ADR-0106).

## Delta à produire

- [ ] Lecteur et rendus purs de la palette (lecture des deux blocs, module TS, `icon.svg`), partagés par le
      générateur, la vérification du front et la garde de la doc.
- [ ] Module engendré `takussan-web/src/lib/palette-de-la-charte.ts` (`PALETTE_CLAIRE`, `PALETTE_SOMBRE`).
- [ ] Générateur `npm run gen:palette` : le module, `icon.svg`, `apple-icon.png`, `favicon.ico`,
      `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, puis les blocs de `design-guidelines.md`.
      Option `--report` : les commentaires qui citent une valeur de la palette courante.
- [ ] Le manifeste, la page hors ligne du service worker et l'image de partage (dégradé compris) lisent le module.
- [ ] `globals.css` : les valeurs de la palette recopiées hors des blocs (pastille de prix, ombres des marqueurs de
      carte) passent par les jetons.
- [ ] Tables de contraste des tests (`contraste-wcag.ts`, `tabs.contrast.test.tsx`) dérivées du module ; les
      pseudo-jetons y sont des références.
- [ ] Les tests qui figent une valeur ou un message contenant une valeur l'expriment en relation.
- [ ] Vérification dans la suite du front : module et `icon.svg` à jour, pixels des PNG et de l'ICO conformes,
      aucune valeur de la palette dans le code (commentaires ignorés), avec auto-épreuve.
- [ ] Garde racine `scripts/check-palette-documentee.mjs` (blocs engendrés de `design-guidelines.md` à jour),
      branchée dans Repo CI.
- [ ] Documentation : tableaux écrits à la main sans valeurs, `CLAUDE.md` (racine et front), README du front et
      `.design-sync/conventions.md` renvoient aux jetons au lieu de recopier des valeurs.

## Critères d'acceptation

- [ ] AC1 — Palette inchangée : la sortie du manifeste, le script du service worker et les tables
      `JETONS_CLAIR` / `JETONS_SOMBRE` sont identiques à leur relevé d'avant le ticket.
- [ ] AC2 — Épreuve de bout en bout : une palette d'essai posée dans `globals.css`, `npm run gen:palette`, puis
      `git diff --stat` ne montre que `globals.css` et des fichiers engendrés. Les tests touchés et les gardes ne
      rougissent que sur des verdicts de contraste, jamais sur une valeur attendue recopiée. Relevé consigné
      ci-dessous, la palette restaurée.
- [ ] AC3 — La vérification du front rougit quand on remet une valeur de la palette en dur dans un fichier du
      code (ablation), et reste verte quand la valeur n'apparaît que dans un commentaire.
- [ ] AC4 — Elle rougit quand `globals.css` change sans régénération : module périmé, `icon.svg` périmé, et pixel
      d'un PNG qui ne correspond plus au jeton (ablation sur chacun).
- [ ] AC5 — La garde racine rougit sur un bloc de `design-guidelines.md` édité à la main ou périmé (ablation), et
      `check-gardes-branchees.mjs` reste vert.

## Hors périmètre

- Réécrire les alias de jetons en `var(--…)` dans les blocs sources (ADR-0145 § 1).
- Réécrire les rapports de contraste cités dans les commentaires : ce sont des relevés datés.
- Les PDF de l'API, qui ne suivent pas la charte aujourd'hui et ne la recopient pas.
- Choisir une nouvelle palette.

## Notes d'implémentation

_(à remplir par implementing-specs)_
