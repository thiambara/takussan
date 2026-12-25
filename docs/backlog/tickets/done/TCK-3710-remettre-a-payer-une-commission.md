---
id: TCK-3710
title: "Remettre à payer une commission soldée ou annulée par erreur"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#85-commissionentry-"
  adr:
    - "docs/adr/0049-attribution-des-transactions-et-grand-livre-des-commissions.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-314--décisions-du-personnel-que-rien-ne-permet-de-reprendre"
tags: [api, front, commissions, notifications, pistes]
---

## Objectif utilisateur

Qui paie les commissions corrige une ligne payée ou annulée par erreur, sans intervention en base.

## Contexte

Réf : **P314.08** du fichier de pistes. `paid` et `cancelled` étaient sans retour : 422 `commission.not_due`, et l'unicité `(lease_id, beneficiary_id)` interdit une ligne neuve.

**Décision du porteur** : validé — « Remettre à payer » sur une commission soldée ou annulée, pour qui peut la payer et jamais son bénéficiaire, sous la même vérification 2FA que le paiement, avec motif, journal et avis au bénéficiaire ; la ligne redevient `due`, son montant ne change pas ; tests : payée puis remise → `due`, second paiement possible ; sans 2FA ou par le bénéficiaire → refus ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0049 § 3, amendée par la session

## Contrat de données

- `POST /api/commissions/{id}/reopen` {reason} → la ligne `due` ; 422 `commission.already_due` si elle l'est déjà.
- Avis `commission.reopened` {amount, reason} au bénéficiaire.
- Journal `commission.reopened` : motif, statut d'avant, et la preuve ou le motif retirés de la ligne.

## Contraintes strictes (métier)

- `payouts.approve` à l'agence de la ligne, jamais le bénéficiaire.
- Même vérification 2FA que `mark-paid` (`ProtectedActions`).
- Le montant figé ne change pas.

## Delta à produire

- [x] Le geste, sa règle, son avis et sa ligne de journal.
- [x] « Remettre à payer… » dans le menu d'une ligne payée ou annulée, au bureau et au téléphone, avec un motif exigé.
- [x] La confirmation d'annulation ne dit plus que la ligne « ne pourra plus être payée ».

## Critères d'acceptation

- [x] AC1 — Payée puis remise → `due`, second paiement possible.
- [x] AC2 — Annulée puis remise → `due`, motif d'annulation retiré.
- [x] AC3 — Sans 2FA, par le bénéficiaire, sans le pouvoir ou d'une autre agence → 403.
- [x] AC4 — Sans motif → 422.

## Hors périmètre

- Corriger la date ou le moyen d'un paiement sans le défaire.
- L'amendement de l'ADR-0049 § 3, réservé à la session.

## Notes d'implémentation

- La preuve du paiement quitte la ligne : la garder ferait compter la ligne dans « payé ce mois ».
- `RemettreAPayer` n'est monté qu'à l'ouverture : le motif d'une ligne ne passe pas à une autre.
- Ablations API : hors du step-up, colonnes gardées, avis retiré, pouvoir non vérifié, bénéficiaire admis — chacune rouge. Front : menu sur sa propre ligne → rouge.
