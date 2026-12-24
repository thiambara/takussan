---
id: TCK-3424
title: "Téléphone couché : le menu de `/app` défile en entier"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: [TCK-3426, TCK-3430]
spec_refs:
  features:
    - "docs/features.md#2-domaines-applicatifs-transverses"
  adr:
    - "docs/adr/0090-la-coque-de-app-sans-barre-du-haut.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-288--téléphone-couché-et-tablette"
tags: [front, navigation, responsive, pistes, adr-0090]
---

## Objectif utilisateur

Sur un téléphone couché, une personne parcourt son menu sur toute la hauteur de l'écran.

## Contexte

Réf : **P288.07** du fichier de pistes. La tête et le pied de la colonne, fixes, ne laissaient que 127 px au menu à 844 × 390.

## Décision du porteur

> sous 30 rem de haut (le seuil de `WelcomeModal`) et dès `md`, la colonne entière de `AppSidebar` défile d'un seul tenant, tête, action principale, « Aller à » et compte compris, par une règle CSS bornée à cette hauteur ; pas de seconde coque, pas de barre d'onglets à cette largeur ; au-dessus de ce seuil rien ne change, l'action et « Aller à » y restent fixes comme TCK-2478 l'a écrit, et son commentaire dit l'exception ; tests : la règle est bornée à la hauteur ; mesure au navigateur à 844 × 390 et 932 × 430 : toutes les commandes s'atteignent au défilement et au clavier ; à 820 × 1180 et 1440 × 900 la coque est inchangée

## Contraintes strictes

- Rien ne change au-dessus de 30 rem de haut, ni dans le tiroir du téléphone.

## Delta à produire

- [x] Une variante `ecran-bas` dans `globals.css` (30 rem de haut ou moins).
- [x] La colonne entière défile sous cette variante, dès `md`.
- [x] Le commentaire de TCK-2478 dit l'exception.

## Critères d'acceptation

- [x] AC1 — À 844 × 390 et 932 × 430, la colonne défile et rien ne défile dedans ; toutes les commandes s'atteignent au clavier et au défilement.
- [x] AC2 — À 820 × 1180 et 1440 × 900, aucune position ne change.

## Hors périmètre

- Les icônes sans nom du rail (P288.06).

## Notes d'implémentation

- Banc hors du dépôt : composant rendu par le test, feuille compilée du dépôt, Chrome sans fenêtre, coque réduite à la rangée de la colonne.
- `src/test/__tests__/style-compile.ts` évalue les classes compilées à une largeur et une hauteur. Piège : `@tailwindcss/postcss` garde son compilateur par `from` ; deux compilations du même nom rendent les classes de la première.
- Ablation : `relative`, `overflow-y-visible`, la borne `md` et la borne de hauteur retirés un à un, rouge à chaque fois.
