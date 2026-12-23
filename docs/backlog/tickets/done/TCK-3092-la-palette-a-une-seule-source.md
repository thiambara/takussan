---
id: TCK-3092
title: "La palette a une seule source : changer les couleurs, c'est éditer `globals.css` et lancer une commande"
status: done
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

- [x] Lecteur et rendus purs de la palette (lecture des deux blocs, module TS, `icon.svg`), partagés par le
      générateur, la vérification du front et la garde de la doc.
- [x] Module engendré `takussan-web/src/lib/palette-de-la-charte.ts` (`PALETTE_CLAIRE`, `PALETTE_SOMBRE`).
- [x] Générateur `npm run gen:palette` : le module, `icon.svg`, `apple-icon.png`, `favicon.ico`,
      `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, puis les blocs de `design-guidelines.md`.
      Option `--report` : les commentaires qui citent une valeur de la palette courante.
- [x] Le manifeste, la page hors ligne du service worker et l'image de partage (dégradé compris) lisent le module.
- [x] `globals.css` : les valeurs de la palette recopiées hors des blocs (pastille de prix, ombres des marqueurs de
      carte) passent par les jetons.
- [x] Tables de contraste des tests (`contraste-wcag.ts`, `tabs.contrast.test.tsx`) dérivées du module ; les
      pseudo-jetons y sont des références.
- [x] Les tests qui figent une valeur ou un message contenant une valeur l'expriment en relation.
- [x] Vérification dans la suite du front : module et `icon.svg` à jour, pixels des PNG et de l'ICO conformes,
      aucune valeur de la palette dans le code (commentaires ignorés), avec auto-épreuve.
- [x] Garde racine `scripts/check-palette-documentee.mjs` (blocs engendrés de `design-guidelines.md` à jour),
      branchée dans Repo CI.
- [x] Documentation : tableaux écrits à la main sans valeurs, `CLAUDE.md` (racine et front), README du front et
      `.design-sync/conventions.md` renvoient aux jetons au lieu de recopier des valeurs.

## Critères d'acceptation

- [x] AC1 — Palette inchangée : la sortie du manifeste, le script du service worker et les tables
      `JETONS_CLAIR` / `JETONS_SOMBRE` sont identiques à leur relevé d'avant le ticket.
- [x] AC2 — Épreuve de bout en bout : une palette d'essai posée dans `globals.css`, `npm run gen:palette`, puis
      `git diff --stat` ne montre que `globals.css` et des fichiers engendrés. Les tests touchés et les gardes ne
      rougissent que sur des verdicts de contraste, jamais sur une valeur attendue recopiée. Relevé consigné
      ci-dessous, la palette restaurée.
- [x] AC3 — La vérification du front rougit quand on remet une valeur de la palette en dur dans un fichier du
      code (ablation), et reste verte quand la valeur n'apparaît que dans un commentaire.
- [x] AC4 — Elle rougit quand `globals.css` change sans régénération : module périmé, `icon.svg` périmé, et pixel
      d'un PNG qui ne correspond plus au jeton (ablation sur chacun).
- [x] AC5 — La garde racine rougit sur un bloc de `design-guidelines.md` édité à la main ou périmé (ablation), et
      `check-gardes-branchees.mjs` reste vert.

## Hors périmètre

- Réécrire les alias de jetons en `var(--…)` dans les blocs sources (ADR-0145 § 1).
- Réécrire les rapports de contraste cités dans les commentaires : ce sont des relevés datés.
- Les PDF de l'API, qui ne suivent pas la charte aujourd'hui et ne la recopient pas.
- Choisir une nouvelle palette.

## Notes d'implémentation

- **Le précédent suivi** : celui de `gen-vocabulaire-du-coffre` (un générateur, et un test de la suite qui vérifie
  que le fichier engendré est à jour), pas celui de `jetons-de-l-app.ts` (une table tenue à la main et confrontée
  au CSS : une copie de plus à changer avec la palette). Le lecteur et les rendus purs vivent dans
  `takussan-web/scripts/palette/palette.mjs`, que partagent le générateur, le test et la garde racine.
- **Icônes** : `icon.svg` sort à l'octet près du rendu d'avant. Les tuiles pleines ont été calées sur les cadres
  du symbole mesurés dans les PNG du TCK-583 (60 % pour la masquable, 62 % pour `apple-icon`) : les cadres
  régénérés sont identiques au pixel près. L'ICO est assemblé à la main (16, 32, 48 px, entrées PNG).
- **Équivalence (AC1)**, relevée sur les versions d'avant extraites de `HEAD` : manifeste, script du service
  worker, script de la page hors ligne et élément de l'image du site identiques ; `JETONS_SOMBRE` identique ;
  `JETONS_CLAIR` gagne une seule clé, `popover-foreground`, que la table recopiée n'avait jamais prise. Effet :
  `ui/dialog`, `ui/dropdown-menu`, `ui/popover` et `ui/select` sont mesurés au lieu d'être comptés, et le cliquet
  `FICHIERS_HORS_JETONS` de `surface-publique.contraste.test.ts` passe de 5 à 1 (consigné dans le test).
- **Épreuve de bout en bout (AC2)**, dans un worktree propre (sans les maquettes locales du playground) :
  1. chaque valeur des deux blocs décalée d'un cran sur le bleu, `npm run gen:palette` : `git diff --stat` =
     `globals.css` + 8 fichiers engendrés (module, `icon.svg`, 3 PNG de `public/icons`, `apple-icon.png`,
     `favicon.ico`, `design-guidelines.md`). Les 81 fichiers de test qui lisent la palette, verts (1 182 tests).
     Ce passage a débusqué trois copies que la garde ne voyait pas, corrigées : la clé de l'ardoise de
     `surface-publique` (elle contenait le « pire pixel », qui dépend des valeurs), le `[31, 24, 18]` de l'AC6 du
     toast (`primitives-existantes-tck-2688`), et l'auto-épreuve de `scripts/check-heritage-encre.mjs`, qui figeait
     `--foreground` et `--background` ;
  2. `--primary` passé à un bleu (`#2f7fb8`) : 13 rouges, tous des verdicts de contraste (chrome publique,
     colonne de `/app`, pastille de prix, famille `primary`, y compris les corrections de TCK-487, qui tombent
     à 3,67:1). Aucun « expected '#a85332' ».
  3. chaque valeur décalée de ±6 par canal (les clairs éclaircis, les sombres assombris), pour exposer les
     ratios figés à deux décimales qu'un décalage d'un cran ne voit pas. Deux copies de plus, corrigées : le
     « 1,05:1 » de TCK-371 dans `portees-sombres` (désormais recalculé depuis les jetons) et les quatre ratios de
     `--chart-3` dans `charts/palette-et-locale` (le seuil reste, les ratios vivent dans le bloc engendré de la
     doc). Le pire pixel du balayage de `surface-publique` se juge désormais sur des entrées hors palette.
- **Coût restant d'un changement de palette, mesuré par l'épreuve 3** — ce qui rougit et demande une main, sans
  être une copie :
  - les **verdicts de seuil** (bord de case vide sur `muted` à 2,97:1 sous l'essai) : la garde fait son travail ;
  - **l'ardoise** de `surface-publique` (dettes consignées avec leur ratio) : le message donne la valeur à
    re-consigner ;
  - les **témoins négatifs**, qui affirment qu'un motif écarté échoue (`StatusBadge` `bg-success/15` sur `muted`,
    le « soi » de la maquette dans `AppSidebar`, l'auto-épreuve de TCK-487 dans `encre-primary`) : une palette
    qui les fait passer les rend caducs, et le test le dit ;
  - les **jetons composés** de `globals.css` (`--encre-douce`, `--encre-douce-inverse`, TCK-2685) : ils se
    recalculent à la main depuis `--foreground`, `--card` et `--background`, et
    `jetons-de-l-app.contraste.test.ts` nomme le canal qui dérive.
- **Hors de `takussan-web/src`**, les seules valeurs de la palette qui restent dans les gardes racine sont des
  contrôles de calcul (`composer('#a85332', '#ffffff', 0.5) === '#d4a999'`) : de l'arithmétique, qu'une autre
  palette ne casse pas.
- **Commentaires** : `npm run gen:palette -- --report` en compte 106 qui citent une valeur de la palette courante
  (relevés datés, hors périmètre).
- **En local**, les gardes qui balaient `src/` (`encre-primary`, `encre-sans-alpha`, `focus-et-contour`,
  `surface-publique`, `check-heritage-encre`) rougissent sur les maquettes non suivies du playground
  (`.git/info/exclude`) : c'est indépendant de ce ticket, et vert dans un arbre propre comme en CI.
