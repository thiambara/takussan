---
id: TCK-3149
title: "Les dialogues et les panneaux suivent le clavier du téléphone"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-259--espace-au-téléphone-de-app"
tags: [front, mobile, ui, pistes, adr-0133]
---

## Objectif utilisateur

Qui remplit un dialogue au téléphone voit son champ et atteint le bouton d'envoi sans fermer le clavier.

## Contexte

Réf : **P259.02** du fichier de pistes.

`FeuilleDuBas` et `PanneauDroit` suivent le clavier ; `DialogContent` et `SheetContent` n'ont aucun réglage, et leur
bouton d'envoi reste dessous.

## Décision du porteur

> `DialogContent` et `SheetContent` suivent le clavier partout (`/app`, site public, console), par le seul variant `saisie:` sous `md` : la surface tient dans la fenêtre visible, son corps défile, `SuiviDeLaFenetre` ramène le champ en vue ; rien ne change hors saisie ni dès `md`, et aucun geste n'est retiré ; une surface qui a déjà son propre réglage le garde ; ADR-0133, amendement du 2026-12-23 ; reste : l'essai sur l'iPhone du porteur, où Safari décale la fenêtre visible

## Contraintes strictes (métier)

- Le réglage vit dans les deux primitives, jamais dialogue par dialogue.
- La saisie ne retire aucun geste (ADR-0133, règle 10).

## Delta à produire

- [x] `DialogContent` et `SheetContent` (quatre côtés) : dans la fenêtre visible en saisie, sous `md`.
- [x] Le champ focalisé ramené en vue, y compris quand l'appelant renomme le `data-slot`.
- [x] Les écrans pleins déjà réglés (les deux palettes, « Nouvelle conversation », la recherche) gardent leur géométrie.
- [x] Tests : abonnement à la mesure, classes par côté, champ ramené en vue.

## Critères d'acceptation

- [x] AC1 — Clavier simulé de 336 px, à 390 × 844 et 360 × 740 : surface et bouton d'envoi dans la fenêtre visible.
- [x] AC2 — Hors saisie, la géométrie est celle d'avant.
- [x] AC3 — Les surfaces déjà réglées occupent la même place qu'avant.

## Hors périmètre

- Les surfaces qui montent leur propre fenêtre base-ui (visionneuse, pièces KYC, récapitulatif d'un geste).

## Reste à faire

l'essai sur l'iPhone du porteur, où Safari décale la fenêtre visible

## Notes d'implémentation

- Le dialogue se centre dans la fenêtre visible et peut la remplir toute : la même règle cale donc un dialogue plein écran
  (la demande de visite) sans réglage à lui.
- Deux appelants défaisaient le centrage d'une façon que la saisie rétablit. Les palettes posent leur `top` : elles
  posent aussi `translate-y-0` en saisie. « Nouvelle conversation » employait `translate-none` : le `-translate-y-1/2` de
  la saisie lui rendait aussi le décalage horizontal, et elle sortait à moitié de l'écran. Vu dans Chrome seulement,
  aucun test jsdom ne l'aurait montré ; un test garde maintenant les classes.
- Un appelant peut renommer le `data-slot` (« Autre heure ») : le suivi vise le nom rendu.
- Banc temporaire, retiré : clavier simulé, polices de repli, contenu d'essai. Le vrai clavier d'iPhone reste à juger.
- `primitives-neuves-tck-2690` épinglait les classes de `SheetContent side="bottom"` au caractère près : il les garde
  hors saisie, l'exclusion étant levée par l'amendement d'ADR-0133.
- Ablation : sans `SuiviDeLaFenetre`, huit tests rougissent ; avec un nom de `data-slot` figé, celui du nom changé.
