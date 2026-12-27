---
id: TCK-3145
title: "Au téléphone, « Enregistrer les modifications » d'un bien passe dans la barre d'action"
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
    - "docs/features.md#11-gestion-des-biens"
  adr:
    - "docs/adr/0136-chaque-page-de-app-a-un-profil-d-espace.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-259--espace-au-téléphone-de-app"
tags: [front, mobile, biens, pistes, adr-0136]
---

## Objectif utilisateur

Qui modifie un bien au téléphone voit « Enregistrer les modifications » dès qu'il a quelque chose à enregistrer,
clavier ouvert ou non.

## Contexte

Réf : **P259.01** du fichier de pistes.

Le pied du formulaire colle au bas de l'écran. Depuis l'ADR-0134, la barre d'onglets et celle du bien y sont fixées,
au-dessus de lui : le bouton est dessous, puis sous le clavier.

## Décision du porteur (déléguée)

> au téléphone (sous `md`), dans la section Édition du bien, la règle de `PiedDEnregistrement` (TCK-2635) : tant qu'il y a des modifications non enregistrées, « Enregistrer les modifications » est dans la barre d'action, à la place des deux gestes du bien et de la barre d'onglets, le compte et « Annuler » restant sous le formulaire ; sans modification, les deux gestes du bien et les onglets restent, et le pied est sous le formulaire, non collant ; un seul « Enregistrer » rendu ; rien ne change dès `md`

## Contraintes strictes (métier)

- Aucun texte neuf, aucune requête changée.
- Un seul « Enregistrer » dans le document, à toute largeur.

## Delta à produire

- [x] `PropertyForm` : sous `md`, le bouton dans la barre d'action tant qu'il y a des modifications ; le pied n'est plus collant.
- [x] `BarreDuBien` : elle cède la place quand un formulaire à enregistrer est déclaré.
- [x] Tests des deux, au téléphone et dès `md`.

## Critères d'acceptation

- [x] AC1 — Au téléphone, une modification met le bouton dans la barre d'action, et lui seul ; il enregistre.
- [x] AC2 — Le compte et « Annuler » restent sous le formulaire.
- [x] AC3 — Sans modification, ou une fois la valeur rendue à l'identique, les gestes du bien et les onglets sont là.
- [x] AC4 — Dès `md`, le pied colle comme avant.

## Hors périmètre

- Les autres `sticky bottom-0` de `/app` : la garde générale que propose la piste n'est pas écrite.

## Notes d'implémentation

- `isDirty` de `useFormState`, et non `dirtyCount`, décide de la barre : une lecture de `form.formState` au rendu peut
  rester figée une fois compilée (TCK-571).
- `BarreDuBien` lit la déclaration de la coque (`useDeclarationDEnTete`) : ni prop ni état remonté par la fiche.
- Sous `md`, le formulaire ne revendique plus le bord bas auprès du dock flottant : il n'y colle plus.
- Les cinq tests rougissaient avant le correctif. Aucun navigateur joué : la barre posée sur le clavier est celle
  d'ADR-0136, déjà en place.
