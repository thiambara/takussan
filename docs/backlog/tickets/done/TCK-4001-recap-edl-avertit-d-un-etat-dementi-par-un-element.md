---
id: TCK-4001
title: "Le récapitulatif d'un état des lieux avertit d'un « Bon » démenti par un élément abîmé"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
  models:
    - "docs/models-spec.md#24-inventory-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-347--valeurs-quun-geste-envoie-doffice-sans-lire-celle-de-lobjet"
tags: [front, etat-des-lieux, pistes]
---

## Objectif utilisateur

L'agent et le locataire voient, avant de signer, l'état d'une pièce ou du logement que personne n'a revu.

## Contexte

Réf : **P347.04** du fichier de pistes. Le parcours pose « Bon » pour chaque pièce et pour le logement (TCK-2647). L'état d'une pièce ne se change que derrière « Modifier la pièce » : un salon aux murs abîmés se signait « Bon ».

## Décision du porteur

> au récapitulatif de l'état des lieux, tant que le brouillon se modifie, un avertissement qui ne bloque pas nomme chaque pièce « Excellent » ou « Bon » qui a un élément endommagé ou manquant, et l'état général dans le même cas ; « usé » n'avertit pas ; l'avertissement d'une pièce mène à elle dans le parcours, où son état se change déjà, et celui de l'état général à son choix, déjà au récapitulatif ; aucune saisie ni écriture neuve, donc aucune retenue renvoyée ; le « Bon » par défaut de TCK-2647 et l'API ne changent pas ; tests : pièce « Bon » aux murs endommagés → avertissement et lien vers la pièce ; état changé → il disparaît ; élément « usé » → aucun ; état des lieux signé → aucun ; l'envoi en signature reste possible, et ouvrir puis quitter l'avertissement n'envoie aucune requête d'écriture ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- Au récapitulatif d'un brouillon modifiable, un bloc nomme chaque pièce et l'état général concernés.
- Textes `fr` et `en`, texte français en `wo`.
- Tests : `RecapEtSignatures.tck-2648.test.tsx`, `ParcoursDeTerrain.tck-2647.test.tsx`.

## Critères d'acceptation

- [x] Pièce « Bon » ou « Excellent » avec un élément abîmé ou manquant → une ligne, qui ouvre cette pièce dans le parcours.
- [x] État général dans le même cas → une ligne, qui porte le curseur sur son choix ; elle disparaît quand il change.
- [x] Élément « usé », ou état des lieux figé ou signé → aucun avertissement.
- [x] L'envoi en signature reste possible.
- [x] Ouvrir la pièce puis la quitter n'envoie aucune écriture, retenue comprise.

## Hors périmètre

- Le « Bon » par défaut de TCK-2647, et l'API.
- Exiger un état choisi avant la signature.

## Notes d'implémentation

- L'état général choisi au récapitulatif ne relisait pas la fiche : revenir d'une pièce aurait remontré l'ancien, et l'avertissement avec lui. Le choix relit maintenant la fiche.
- Ablation : composant d'avant remis, 6 tests rouges ; correctif remis, tous verts. Le test du parcours quitté sans écriture était déjà vert avant : c'est un témoin, pas une garde de ce correctif.
