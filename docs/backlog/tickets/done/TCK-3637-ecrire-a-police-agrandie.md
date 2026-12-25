---
id: TCK-3637
title: "Police du navigateur agrandie : « Écrire » sur la fiche d'un bien ouvre toujours une messagerie, et « Envoyer » reste à l'écran"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3414, TCK-3428]
blocks: []
spec_refs:
  features:
    - "docs/features.md#2-domaines-applicatifs-transverses"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-307--police-du-navigateur-agrandie-et-zoom-de-200-"
tags: [front, accessibilite, messagerie, dock, pistes]
---

## Objectif utilisateur

La personne qui agrandit la police de son navigateur peut écrire au contact d'un bien, comme les autres.

## Contexte

Réfs : **P307.01**, **P307.02** et **P307.07** du fichier de pistes. Une seule cause : le panneau de messagerie, ses seuils et le dock comptaient en pixels, quand le CSS et les contenus suivent la police.

- Entre les deux seuils, « Écrire » ouvrait un panneau que le CSS cachait : rien ne bougeait à l'écran.
- À 24 px sur un portable, « Envoyer » passait sous le bord du panneau, et le panneau recouvrait « Visiter ».
- À 24 px, « Messagerie » se posait sur le bas du comparateur.

## Delta à produire

- [x] Seuils `md` et `lg` en `rem` pour `ChatDraftContext`, `CorpsDuWidget` et `PropertyMobileBottomBar`, qui sortent de la dette de `seuils-en-rem.test.ts`.
- [x] Panneau de 32,5 × 22,5 `rem` (520 × 360 à 16 px) ; la zone du milieu du brouillon rétrécit et défile.
- [x] Le dock rend la somme des hauteurs déclarées en `rem`.

## Critères d'acceptation

- [x] AC1 — À 900 px (police de 20 et 24) et 1000 px (24), « Écrire » mène à la messagerie.
- [x] AC2 — À 1366 et 1180 px en police de 24, et 1180 en 20, le panneau se pose au-dessus de la barre basse.
- [x] AC3 — Aucune cote du panneau en pixels.
- [x] AC4 — À 16 px, positions et tailles inchangées.

## Hors périmètre

- Les autres fichiers de la dette de `seuils-en-rem.test.ts` : ce sont d'autres écrans.
- Les autres pistes de l'angle 307 (P307.04 à P307.06).

## Notes d'implémentation

- Les hauteurs se déclarent toujours en px au dock (les relevés du parc le sont) ; seule la valeur rendue change. Il ne mesure toujours rien.
- L'essai au navigateur de ces mêmes valeurs est celui du mesureur (`Mesure` du 2026-12-25) ; il n'a pas été rejoué ici.
- Ablation : anciens composants remis, 22 tests rouges sur 68.
