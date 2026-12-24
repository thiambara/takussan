---
id: TCK-3463
title: "Un encaissement saisi après l'import du relevé est proposé à sa ligne"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#41-bankstatementline-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [back, compta, rapprochement, paiements, pistes]
---

## Objectif utilisateur

L'administrateur qui découvre un virement sur son relevé, puis saisit le paiement, le voit proposé à la bonne ligne sans le chercher.

## Contexte

Réf : **P281.07** du fichier de pistes, `validé`. Critères accordés : V7, et V1 possible (ce qui est proposé au rapprochement). Seule la lecture du fichier importé lançait le rapprochement.

## Décision du porteur

> à l'enregistrement d'un encaissement réglé à la main, après le commit et en file, le rapprochement rejoue les seules lignes `unmatched` des relevés ouverts de l'agence, au même montant, à la même devise et dans la fenêtre du rapprochement ; loyers et paiements de réservation ; sans bouton ; rien ne se confirme seul ; tests : paiement saisi après l'import → ligne suggérée à 95, ligne confirmée ou ignorée intacte, autre agence intacte

## Contrat de données

- Aucune route ni forme ne change. Job neuf, file `reconciliation`, déclenché par `POST /api/lease-payments/{id}/mark-paid`, `POST /api/lease-payments/{id}/late-fee/mark-paid` et `POST /api/bookings/{id}/payments` (ligne `paid`).

## Delta à produire

- [x] `RematchAfterManualSettlementJob` : retient les lignes que ce paiement peut expliquer, et les remet à `MatchBankStatementLinesJob`.
- [x] `ReconciliationMatcher::WINDOW_DAYS` : la fenêtre, écrite une fois.
- [x] `MatchBankStatementLinesJob` relit chaque ligne sous verrou avant d'écrire.
- [x] Tests : `RematchAfterManualSettlementTest`.

## Critères d'acceptation

- [x] AC1 — Loyer réglé après l'import, référence exacte : ligne proposée à 95, rien de confirmé.
- [x] AC2 — Paiement de réservation saisi après l'import : ligne proposée.
- [x] AC3 — Lignes confirmée, ignorée, d'un autre montant, d'une autre devise, hors fenêtre, en débit, d'un relevé clos ou d'une autre agence : inchangées.
- [x] AC4 — Une ligne ignorée pendant le jugement le reste.

## Hors périmètre

- Un geste « Relancer les suggestions ».
- Les factures : le matcher les juge sur leur date d'émission, payées ou non, donc dès l'import.
- La ligne libérée par une autre confirmation, une ignorance ou une annulation.

## Notes d'implémentation

- Chaque ligne retenue est rejugée contre tous les candidats, comme à l'import : si le nouveau paiement la rend ambiguë, rien n'est proposé (TCK-827).
- La pénalité réglée à la main rejoue aussi : réglée le jour du loyer, elle change le montant attendu du virement (TCK-833).
- Le job de lot lisait la ligne, jugeait, puis écrivait sans la relire. Sans conséquence juste après l'import, cela aurait défait un geste de l'admin maintenant que le job tourne pendant son travail. Mesuré avant correctif : ligne ignorée pendant le jugement → réécrite `suggested`.
- Ablations, chacune remise : filtre d'agence, filtre de statut du relevé, relecture sous verrou → 1 rouge sur 6 chacune ; sans les déclencheurs → 5 rouges sur 6.
