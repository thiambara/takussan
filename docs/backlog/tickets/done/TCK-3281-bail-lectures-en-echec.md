---
id: TCK-3281
title: "Encaissement, fiche et renouvellement d'un bail : une lecture en échec se dit"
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
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, baux, erreurs, pistes]
---

## Objectif utilisateur

Ne plus annoncer « aucune échéance », « Échéancier (0) », « Pas encore établi » ou l'absence de garant quand rien n'a été lu.

## Contexte

Réf : **P269.09** du fichier de pistes. Lectures en 500 : on ne pouvait pas encaisser, pour une raison fausse ; la fiche proposait « Ajouter un garant » ; le renouvellement taisait l'avertissement de TCK-2316.

## Delta à produire

- [x] « Enregistrer un paiement » : échec et « Réessayer » à la place de « Aucune échéance » ; squelette pendant la lecture.
- [x] Fiche : l'échéancier non lu ne se compte pas ; « Pas encore établi » et « Ajouter un garant » n'apparaissent que sur une lecture reçue ; l'échec des documents et des garants se dit.
- [x] Renouvellement : garants non lus, le récapitulatif le dit.

## Critères d'acceptation

- [x] AC1 — Chaque lecture en échec, seule, est dite avec « Réessayer ».
- [x] AC2 — Le renouvellement reste confirmable : l'envoi ne change pas.

## Hors périmètre

- L'API, inchangée.

## Notes d'implémentation

- `useLeaseGuarantors` ne rend jamais 403 : l'API filtre la liste.
- Les textes existaient (`lease.schedule.error`, `lease.guarantor.lectureEchouee`, `lease.fiche.documents.erreur`).
- Ablation : 6 rouges sur 6.
