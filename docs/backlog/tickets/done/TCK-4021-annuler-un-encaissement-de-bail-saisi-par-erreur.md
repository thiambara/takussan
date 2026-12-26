---
id: TCK-4021
title: "Annuler un encaissement de bail saisi à la main par erreur"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-349--encaissement-saisi-par-erreur-à-la-main"
tags: [api, front, paiements, baux, pistes]
---

## Objectif utilisateur

L'administrateur de l'agence défait un loyer, des charges ou une caution notés payés par erreur : l'échéance redevient due et sort des comptes.

## Contexte

Réf : **P349.01** du fichier de pistes. Une échéance payée ne pouvait plus que se faire rembourser par un fournisseur. Règle : ADR-0158, points 1 à 5.

## Décision du porteur

> ADR-0158, points 1 à 5 : l'administrateur de l'agence peut « Annuler cet encaissement » sur une échéance de bail marquée payée à la main, avec un motif obligatoire ; l'échéance redevient due, sans date ni moyen, et la quittance ne se télécharge plus ; le journal garde le montant, la date, le moyen, la référence, l'auteur de la saisie et celui de l'annulation ; le locataire et le bailleur qui avaient reçu l'avis de l'encaissement reçoivent un avis rectificatif ; refusé 422, en disant quoi défaire, si l'échéance est rapprochée de la banque, dans un reversement pas encore versé, réglée en ligne, ou si c'est une caution déjà restituée ; sous verrou, une seule fois ; tests, par la route : payée puis annulée puis payée à la bonne date → une seule somme au relevé ; chaque refus ; agent, bailleur ou autre agence → 403 ; sans motif → 422 ; les deux avis et la ligne du journal ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Seul un encaissement saisi à la main s'annule ; ce qu'un fournisseur a constaté passe par lui.
- Refusé tant que la ligne est rapprochée, dans un reversement, ou que la caution est restituée : le refus dit quoi défaire.
- Aucun reversement constaté, aucun avis de remboursement.

## Delta à produire

- [x] `POST /api/lease-payments/{payment}/annul` (`reason`), `AnnulationDEncaissement`, `EncaissementSaisi`, `LeasePolicy::annulPayment`, `abilities.annul_payment`.
- [x] La matrice des statuts garde `paid → refunded` ; la sortie vers « due » ne s'ouvre que par le service d'annulation.
- [x] Avis `lease_payment.annulled` et `lease_payment.annulled_landlord` ; événement de journal `lease_payment_annulled`.
- [x] « Annuler cet encaissement » au menu de l'échéancier, et sur la carte de la caution, absente de l'échéancier.

## Critères d'acceptation

- [x] AC1 — Payée, annulée, payée à la bonne date → une seule somme au relevé.
- [x] AC2 — Pas payée, remboursée, réglée en ligne, rapprochée, dans un reversement, caution restituée → 422, rien n'est écrit.
- [x] AC3 — Agent, bailleur, locataire, autre agence → 403 ; sans motif → 422.
- [x] AC4 — Les deux avis et la ligne du journal.

## Hors périmètre

- Un encaissement déjà versé au bailleur : P349.03.

## Notes d'implémentation

- Hypothèse : « administrateur de l'agence » se juge par la capacité `payments.refund`, que lui seul détient par défaut (précédent : `refundDuplicate`).
- Hypothèse : aucun second facteur n'est exigé, la décision n'en parle pas ; l'abandon d'une échéance (P345.04) l'exigeait par décision.
- L'avis rectificatif suit `marked_paid_at` : une ligne saisie déjà payée n'avait averti personne.
- L'échéance revient `late` si une pénalité lui a été appliquée, `pending` sinon ; son retard se lit de sa date.
- Une ligne ignorée au rapprochement cesse de l'être : l'avoir ignorée valait pour l'encaissement annulé.
- Ablation : date gardée, contrôles du rapprochement et du reversement retirés, avis envoyé à tous → 4 rouges sur 13.
