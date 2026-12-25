---
id: TCK-3604
title: "« Créer un bail » retient le bien « Loué » que la fiche nomme, ou dit pourquoi il ne l'est pas"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-776, TCK-2643]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [front, lease, properties, pistes]
---

## Objectif utilisateur

L'agent qui ouvre « Créer un bail » depuis la fiche d'un logement « Loué » et vide y trouve ce logement déjà choisi.

## Contexte

Réf : **P300.02** du fichier de pistes. Le sélecteur écarte les biens `rented` (P15.09, TCK-776) et la fiche offre pourtant le geste : le formulaire s'ouvrait sans bien, sans le dire. Critère accordé : V7.

## Décision du porteur

> le sélecteur garde sa liste sans « Loué », sauf le bien que nomme `?property=` : s'il est `rented` et sans bail en cours, il est proposé et choisi ; sinon le formulaire dit pourquoi il n'est pas retenu ; tests : bien `rented` au bail échu → choisi, bail en cours → la raison, sans `?property=` → liste inchangée ; texte français en `wo`

## Hypothèses (mode sans humain)

- « Bail en cours » se lit dans `occupancy` : occupé, préavis, ou un bail servi avec le bloc. Un bail signé qui n'a pas commencé ne retient pas le bien à lui seul : le formulaire prévient déjà quand les dates se croisent (ADR-0148).
- Quatre raisons sont dites : bail en cours, vendu, archivé, introuvable (bien absent, ou d'une autre agence : l'API ne les distingue pas, l'écran non plus).
- Un bien au statut proposable mais absent de la liste lue (statut changé entre-temps) est retenu.

## Delta attendu

- [x] `useBienNommePourUnBail` : le bien nommé, lu seul, avec les champs de la liste.
- [x] Le formulaire l'ajoute aux biens proposés et le choisit, ou affiche la raison au-dessus du sélecteur.

## Critères d'acceptation

- [x] Bien `rented` au bail échu → choisi, et présent dans la liste.
- [x] Bail en cours ou préavis, vendu, archivé, introuvable → la raison.
- [x] Sans `?property=` → liste inchangée, aucune lecture de plus.

## Hors périmètre

- La liste de TCK-776 ne change pas ; l'API ne change pas.

## Notes d'implémentation

- Ablation : sans la raison « bail en cours » et sans l'ajout du bien à la liste, trois tests de `CreateLeaseForm.bien-nomme.test.tsx` rougissent ; remis, 8 verts.
- Le verdict se prend une fois : une relecture qui le changerait démonterait le formulaire, et la saisie avec.
