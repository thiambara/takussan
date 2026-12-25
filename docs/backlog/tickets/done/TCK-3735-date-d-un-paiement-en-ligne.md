---
id: TCK-3735
title: "Un paiement en ligne et un remboursement portent l'heure du fournisseur, sinon celle de leur première réception"
status: done
phase: P1
family: bug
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
    - "docs/models-spec.md#15-leasepayment-"
    - "docs/models-spec.md#63-integrationwebhooklog-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-315--la-date-dun-paiement-en-ligne"
tags: [backend, payments, webhooks, payouts, pistes]
---

## Objectif utilisateur

Le locataire, le bailleur et l'agence lisent la date à laquelle le loyer a été payé, et non celle où Takussan l'a appris.

## Contexte

Réf : **P315.01**, **P315.02**, **P315.05**, **P315.06** du fichier de pistes. Même cause et même correctif pour les quatre : la passerelle écrivait l'heure du traitement. La règle est écrite dans l'ADR-0039 (amendement du 2026-12-25).

## Décision du porteur

> **P315.01** — un succès porte l'heure du fournisseur si elle est comprise entre l'ouverture du paiement et maintenant ; sinon l'heure de première réception, que le rejeu lit au journal ; l'heure de traitement est gardée à part ; les paiements déjà datés ne changent pas ; tests : heure du fournisseur valide, absente, future, antérieure à l'ouverture ; rejeu tardif → heure de première réception ; spec : ADR-0039, amendée par la session
>
> **P315.02** — avec P315.01, qui remet la pièce dans son mois ; le taux de commission reste celui du traitement, faute d'historique des taux ; tests : payé le dernier soir et confirmé après minuit → relevé du mois du paiement, échéance hors des impayés ; spec : ADR-0039, amendée par la session
>
> **P315.05** — avec P315.01 : l'heure du fournisseur est gardée dans la trace du paiement, pour le webhook comme pour la vérification, et n'est jamais effacée ; aucun geste de correction dans ce ticket ; test : webhook puis rejeu → l'heure d'origine est toujours lisible
>
> **P315.06** — avec P315.01, même règle : un remboursement porte l'heure du fournisseur si elle existe et reste dans ses bornes, sinon celle de la première réception ; tests : remboursement rejoué trois jours plus tard → sa première date ; spec : ADR-0039, amendée par la session

## Delta à produire

- [x] `PaymentDates` : l'heure du fournisseur et ses bornes, la première réception lue au journal, la trace `metadata.gateway_dates`.
- [x] Wave rend `when_completed` (webhook et vérification, sur un succès seulement) ; Lemon Squeezy, `created_at` et `refunded_at` ; Orange Money ne date rien.
- [x] `paid_at`, `late_fee_paid_at`, le `Payout` constaté, la reprise au bailleur et le signalement à la plateforme prennent cette date.
- [x] L'heure de traitement va dans `marked_paid_at` d'un loyer, `metadata.gateway.late_fee_processed_at` de la pénalité, et la trace.
- [x] Tests : `DateDuPaiementEnLigneTest` ; `FakeWave` et `LeaseDueFixture` savent dire `when_completed`.

## Critères d'acceptation

- [x] Heure du fournisseur valide → elle ; absente, illisible, future ou antérieure à l'ouverture → la première réception.
- [x] Rejeu ou nouvel essai tardif → l'heure de la première réception authentifiée, dans l'agence de l'intégration.
- [x] Un paiement déjà daté ne change pas.
- [x] Payé le dernier soir et confirmé après minuit → encaissé du mois du paiement, hors des impayés, au taux du traitement.
- [x] Vérifié six semaines plus tard → la quittance du lien reste lisible, et le loyer entre au résumé de la semaine du traitement.
- [x] Webhook, nouvel essai puis vérification à une autre heure → l'heure d'origine est toujours lisible.
- [x] Remboursement rejoué trois jours plus tard, ou reçu avant son `paid` → sa première date.

## Hors périmètre

- Tout geste de correction d'une date (P315.05) ; l'historique des taux (P315.02).
- `models-spec.md` définit encore `marked_paid_at` comme le seul enregistrement par l'agence : à reporter par `/sync-specs`.
- L'instantané quotidien de la plateforme n'est écrit que pour la veille (ADR-0057) : un encaissement daté d'un jour plus ancien demande `metrics:snapshot --date=…`.

## Notes d'implémentation

- `marked_paid_at` a été choisi parce que le lien de quittance et le résumé du lundi le lisent déjà en premier.
- La trace est à la racine de `metadata` : `recordInitiation` réécrit `gateway` à chaque nouveau checkout.
- Sans ouverture connue (ligne antérieure à `initiated_at`), l'heure du fournisseur ne se vérifie pas : première réception.
- Le nouvel essai d'un fournisseur ouvre une ligne de journal neuve : la première réception se cherche donc par événement, pas sur la seule ligne rejouée.
- Ablations, chacune rouge : borne basse, borne haute, réception authentifiée, agence de la réception, première et non dernière, `marked_paid_at`, `late_fee_processed_at`, date du remboursement en attente, date du constaté. L'ablation « authentifiée » était d'abord verte : le cas a été réécrit.
