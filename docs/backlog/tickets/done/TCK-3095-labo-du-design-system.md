---
id: TCK-3095
title: "Labo du design system : thèmes complets, typographie, formes, densité, profondeur, lien de partage"
status: done
phase: P2
family: technique
estimate: L
wave: null
created: 2026-12-17
updated: 2026-12-17
depends_on: [TCK-3094]
blocks: []
spec_refs:
  features:
    - docs/design-guidelines.md
  models: []
tags: [technique, design, outillage, preproduction, porteur]
---

## Objectif utilisateur

Le labo de palettes (TCK-3094) ne change que les couleurs. Le porteur veut essayer le design system entier sur le vrai
site : la typographie, les formes, la densité, la profondeur — par thèmes complets inspirés de grandes marques, et axe
par axe. Toujours en local et sur la préproduction seulement (ADR-0146, amendement du 2026-12-17).

## Contrat

- **Thèmes** : Takussan, Apple, Airbnb, Stripe, Linear, Revolut — chacun pose les cinq axes ; chaque axe se change seul
  ensuite (les couleurs d'Apple avec la typographie d'Airbnb).
- **Couleurs** : ce que livre TCK-3094 (palettes, la sienne, collage, lisibilité WCAG).
- **Typographie** : police des titres et du texte (catalogue de polices libres, Google Fonts à la demande, « Système »),
  échelle des tailles, graisse, interlettrage, interligne.
- **Formes et profondeur** : rayon (angles droits → pilules), densité (×0,8 → ×1,2), ombres (charte, plates, douces,
  marquées), épaisseur des bordures (0 → 2 px).
- **Export** : feuille CSS sous `:root`, JSON ; **lien de partage** `?labo=<code>`.
- Les jetons sont RELEVÉS dans les feuilles chargées, jamais recopiés ; le labo lui-même garde la charte.

## Critères d'acceptation

1. Sur une page réelle, chaque axe déplace une valeur calculée d'un élément du site : padding d'un bouton (densité),
   rayon d'une carte (rayon), taille de `.text-sm` (échelle), graisse d'un titre (graisse), `box-shadow` (profondeur),
   `font-family` du corps et d'un titre (polices) — à 390 et à 1280 px.
2. Les mêmes valeurs, mesurées sur le labo, ne bougent pas.
3. Revenir à Takussan retire la feuille et le lien des polices ; la page retrouve ses valeurs d'origine.
4. Un lien de partage ouvert dans un autre navigateur applique les mêmes réglages ; un code abîmé n'applique rien.
5. En production (hôte `www.takussan.com`), aucune trace du labo dans le HTML.

## Ce qui ne suit pas — mesuré, pas supposé

Relevé du 2026-12-17 sur `src/` (`grep -rhoE`), hors du labo :

- **41 % des tailles de texte sont arbitraires** : 4 686 `text-[…]` (dont 1 607 `text-[13px]`) contre 6 791 classes
  de l'échelle. Une échelle qui ne multipliait que `--text-*` en manquait donc près de la moitié : le labo réémet
  aussi chaque règle `font-size` de classe, une longueur littérale multipliée, le reste repris tel quel. Mesuré au
  navigateur : 136 textes arbitraires sur 137 suivent l'échelle à 1280 px, 138 sur 138 à 390 px (`/fr`).
- Même traitement pour les rayons arbitraires (`rounded-[…]`, 59 usages) ; `rounded-full` reste rond.
- **Les espacements arbitraires ne suivent pas la densité** : 1 816 `p-[…px]`, `gap-[…px]`, `h-[…px]`, `w-[…px]`,
  `size-[…px]`… La densité ne multiplie que `--spacing`, donc toute l'échelle `p-4`, `gap-2`, `h-10`.
- La graisse ne déplace que `semibold`, `bold`, `extrabold` et `black` : le texte courant (400, 500) ne bouge pas,
  c'est voulu — un titre devient plus ou moins appuyé, pas le corps.
- L'interlettrage s'ajoute aux `tracking-*` et au corps ; un `tracking-[…]` arbitraire ne le reçoit pas en plus.
- Une règle de composant écrite hors d'une classe (sélecteur d'élément, `*`, `::before`) ne bouge pas.

## Vérifié

- Au navigateur (Chromium, `next dev`, `/fr`), à 1280 et à 390 px : chaque axe déplace une valeur calculée d'un
  élément du site — police du corps (DM Sans → Inter) et des titres (Bricolage → Fraunces), graisse 600 → 800,
  `.text-sm` 14 → 16,8 px, interligne 20 → 31,2 px, interlettrage du corps, padding d'un bouton 14 → 16,8 px,
  rayon 14 → 42 px, ombre `shadow-lg` réécrite, bordure 1 → 2 px ; les mêmes mesures sur le labo n'ont pas bougé ;
  « Charte d'origine » rend des valeurs identiques à celles d'avant ; aucune erreur JS.
- Le relevé des ombres a été pris dans le CSS construit : 113 règles posent `--tw-shadow` (classes nommées,
  arbitraires, sous variantes), d'où un relevé du CSSOM plutôt qu'une liste de classes écrite à la main.
- **La cascade de la page tient** : la feuille du labo est hors couche, donc plus forte que toute couche ; une
  réécriture de `.border-b` battrait `last:border-b-0` (43 règles de bordure à 0 dans le CSS construit) et une ombre
  réécrite battrait `md:shadow-none`. Le labo réémet donc TOUTES les règles de classe d'une famille réglée, dans
  l'ordre des sources. Mesuré au navigateur sous ombres marquées, bordures de 2 px et échelle ×1,1, sur `/fr` et
  `/fr/properties` à 1280 et 390 px (1 045 à 2 367 éléments) : aucun élément ne gagne une ombre ni une bordure qu'il
  n'avait pas. Ablation : sans la réémission des règles inchangées, trois tests du moteur rougissent.
- Les 16 familles du catalogue répondent 200 chez Google Fonts, plages de graisse comprises.
