---
id: TCK-3252
title: "Téléphone couché et tablette : dialogues et feuilles restent au-dessus du clavier"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: ["TCK-3250"]
blocks: []
spec_refs:
  features:
    - "docs/features.md#28-internationalisation--préférences"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-270--site-public-au-téléphone-pendant-la-saisie"
tags: [front, mobile, ui, pistes, adr-0133]
---

## Objectif utilisateur

Qui remplit un dialogue ou une feuille sur un téléphone couché ou une tablette atteint son bouton sans fermer le clavier.

## Contexte

Réf : **P270.06** du fichier de pistes.

Le réglage de saisie des primitives était borné à `md` (768 px). Un téléphone couché (844 px) et une tablette (820 px)
n'en avaient donc aucun : la surface restait sous le clavier. ADR-0133 § 15 lève la borne.

## Décision du porteur

> le réglage de saisie de `DialogContent`, `SheetContent`, `FeuilleDuBas` et `FeuilleDeLien` ne se borne plus à `md` : il vaut à toute largeur, puisqu'il ne joue qu'en saisie tactile ; rien ne change à la souris ni hors saisie ; un panneau latéral se cale sur la fenêtre visible sans changer de côté ni de largeur ; tests : chaque primitive porte son réglage sans borne de largeur ; à juger ensuite sur un téléphone couché et une tablette ; spec : ADR-0133, amendée par la session

## Delta à produire

- [x] `DialogContent`, `SheetContent` (quatre côtés, donc `FeuilleDeLien`) et `FeuilleDuBas` : le réglage de saisie sans borne de largeur.
- [x] `FeuilleDuBas` dès `md` : le panneau latéral se cale sur la fenêtre visible, à sa place et à sa largeur ; le dialogue s'y centre.
- [x] « Nouvelle conversation », plein écran jusqu'à `lg` : elle défait le centrage de la saisie sous la même borne.

## Critères d'acceptation

- [x] AC1 — Clavier simulé à 844 × 390, 820 × 1180 et 1180 × 820 : chaque surface tient dans la fenêtre visible, et le champ focalisé avec elle.
- [x] AC2 — Hors saisie, la géométrie ne change pas.
- [x] AC3 — Un panneau latéral garde son côté et sa largeur.

## Hors périmètre

- `PanneauDroit`, borné à `xl` et non à `md` : au-delà, il n'est pas modal et n'est pas abonné à la mesure.
- L'essai sur un téléphone couché et sur une tablette : la hauteur de leurs claviers est supposée (ADR-0133).

## Notes d'implémentation

- Banc temporaire, retiré : HTML rendu par les vrais composants, CSS du dépôt, Chrome en tactile. `FeuilleDeLien` à 820 × 1180, clavier à 780 : bouton de 1116 à 1164 avant, de 716 à 764 après ; à 844 × 390, clavier à 180 : de 326 à 374, puis de 117 à 165. Panneau de `FeuilleDuBas` à 844 × 390 : de 0 à 390, puis de 0 à 180, toujours de x = 364 à 844.
- Les zones sûres du pied et du corps de `FeuilleDuBas` gardent `max-md:saisie:` : dès `md`, ces marges ne portent pas de zone sûre, et une classe sans borne écraserait `md:p-5`.
- Dès `md`, une palette de commandes ouverte en saisie tactile se centre dans la fenêtre visible, au lieu de rester à 112 px (96 dans la console) du haut.
- Ablation : les trois primitives remises à leur état d'avant, neuf tests rougissent.
