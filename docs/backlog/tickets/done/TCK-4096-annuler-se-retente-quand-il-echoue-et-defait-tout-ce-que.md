---
id: TCK-4096
title: "« Annuler » se retente quand il échoue, et défait tout ce que le geste a fait"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-396--annuler-juste-après-un-geste-réussi"
tags: [api, front, demandes, messages, rapprochement, migration, pistes]
---

## Objectif utilisateur

« Annuler », offert après un geste réussi, se retente après un échec, ne défait que son propre geste et remet ce que le geste avait retiré.

## Contexte

Réf : **P396.01**, **P396.02**, **P396.03**, **P396.04** du fichier de pistes. Après « Demande traitée » ou « Traité », un « Annuler » coupé par le réseau disparaissait sans autre voie de retour ; sur une demande déjà traitée par un collègue, il défaisait le geste du collègue ; au rapprochement, il ne rendait pas la ligne de relevé proposée.

## Décision du porteur (déléguée)

> Une demande déjà traitée par un collègue se dit sans erreur et sans « Annuler » : le geste n'est pas le sien.
>
> La ligne de relevé est rendue par une trace écrite au moment de l'ignorer, et non en rejouant le rapprochement, qui ne se joue qu'à l'import.

## Contraintes strictes (métier)

- Une ligne confirmée ou proposée ailleurs entre-temps n'est jamais reprise.
- Aucun nouvel avis.

## Delta à produire

- [x] Demandes : l'erreur d'« Annuler » porte de nouveau « Annuler » ; 422 `lead.not_handled` vaut réussi.
- [x] Demandes : traitée avant par un collègue → « Un collègue avait déjà traité cette demande. », sans « Annuler ».
- [x] Boîte des messages : l'alerte d'un « Annuler » refusé porte de nouveau « Annuler ».
- [x] Rapprochement : `reconciliation_ignored_payments.released_lines` retient les lignes libérées, `unignore` les rend si elles sont encore libres et si le paiement reste à rapprocher.
- [x] Migration `2026_12_27_396010`.

## Critères d'acceptation

- [x] AC1 — « Annuler » coupé, puis retenté depuis l'erreur → demande remise à traiter.
- [x] AC2 — Demande traitée par un collègue → dit, aucun « Annuler ».
- [x] AC3 — « Annuler » refusé dans la boîte → alerte avec « Annuler », qui rejoue le geste.
- [x] AC4 — Paiement ignoré puis rétabli → sa ligne proposée lui revient.

## Hors périmètre

- Relance de visite (P350.04) et encaissements (angle 349).
