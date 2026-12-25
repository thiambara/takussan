---
id: TCK-3684
title: "Le reçu nomme le payeur et le moyen, et le retour de paiement dit la réservation annulée et l'argent rendu"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#6-bookingpayment"
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-320--facture-ou-acompte-de-réservation-payé-en-ligne-sans-avis-ni-reçu"
tags: [back, front, payments, booking, pdf, pistes]
---

## Objectif utilisateur

Le client lit sur son reçu qui a payé et par quel moyen, et sur la page de retour ce qui est vraiment arrivé à son argent.

## Contexte

Réf : **P320.07** du fichier de pistes. Les libellés du moyen sur les actes étaient le reste de P26.06 (TCK-836), remis « après P06.03 », livré par TCK-672.

## Décision du porteur (déléguée)

> sur le reçu de réservation, « Bénéficiaire » devient « Payé par » ; la ligne « Méthode » du reçu de réservation et de la quittance de loyer imprime le libellé de `money_out.notice.methods`, jamais le code (sans moyen, l'affichage actuel ne change pas). Sur la page de retour, un paiement de réservation annulé dit « Cette réservation a été annulée » au lieu de « Cette échéance a été annulée », texte compris, avec ou sans remboursement en attente ; un paiement `refunded` sans remboursement en attente, loyer compris, dit « Ce paiement vous a été remboursé », sans « L'agence vous le rendra ». Un remboursement encore en attente garde ses phrases actuelles ; reste : les mots de la page de retour pour une facture annulée

## Reste à faire

> les mots de la page de retour pour une facture annulée

## Contrat de données

Existant, inchangé : `payment_method` des deux paiements, `status` et `refund_pending` de `verify`.

## Direction UX / Artistique

La carte du retour ne change pas de forme : seuls ses mots changent.

## Contraintes strictes (métier)

- `refund_pending` l'emporte sur `refunded` : un doublon peut rester à rendre.
- Les actes restent rendus en français, quelle que soit la langue du lecteur (TCK-672).

## Delta à produire

- [x] Gabarits `pdf.receipts.booking` et `pdf.receipts.rent`.
- [x] Page de retour : l'issue « déjà remboursé », et les phrases de la réservation annulée.
- [x] Libellés `fr` et `en`, le texte français en `wo`.
- [x] Tests des deux gabarits et de la page de retour.

## Critères d'acceptation

- [x] AC1 — Le reçu de réservation dit « Payé par », jamais « Bénéficiaire », et le moyen en mots.
- [x] AC2 — La quittance de loyer dit le moyen en mots, y compris demandée en anglais ; sans moyen, « — » et « n/a » restent.
- [x] AC3 — Une réservation annulée se dit telle, avec et sans remboursement en attente ; un loyer annulé garde « Cette échéance ».
- [x] AC4 — `refunded` sans remboursement en attente : « Ce paiement vous a été remboursé », sans promesse, loyer compris.
- [x] AC5 — `refunded` avec un remboursement en attente garde les phrases du remboursement à venir.

## Hors périmètre

- Le reçu d'un paiement remboursé (P320.03) et le statut imprimé sur la facture (P320.05), à valider.

## Notes d'implémentation

- « Ce paiement vous a été remboursé » n'a pas de second paragraphe : la décision n'en donne pas, et « rien à faire » serait faux, un séjour confirmé redemandant l'acompte (`aRegler`, P320.03).
- La ligne « Statut » de la carte suit le titre (« Réservation annulée », « Remboursé ») : elle disait « Échéance annulée » et « Remboursement à venir ».
- « Contacter l'agence » reste offert sur un loyer déjà remboursé, comme avant.
- Ablation : `refunded` lu avant `refund_pending` → AC5 rouge.
