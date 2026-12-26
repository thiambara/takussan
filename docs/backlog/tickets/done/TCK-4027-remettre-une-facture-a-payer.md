---
id: TCK-4027
title: "Saisir le règlement d’une facture, et la remettre à payer après une erreur"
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
    - "docs/models-spec.md#25-invoice-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-349--encaissement-saisi-par-erreur-à-la-main"
tags: [api, front, factures, paiements, pistes]
---

## Objectif utilisateur

« Marquer payée » demande la date et le moyen ; l'administrateur remet à payer une facture notée payée par erreur, sous son numéro.

## Contexte

Réf : **P349.05** du fichier de pistes. Un clic notait la facture payée, sans date ni moyen, et les six gestes de la fiche se fermaient. Règle : ADR-0158, points 3 à 6 et 8.

## Décision du porteur

> ADR-0158, points 3 à 6 et 8 : « Marquer payée » demande la date, au plus tard le jour même, et le moyen, puis une confirmation, et l'API les garde ; « Remettre à payer », pour l'administrateur de l'agence, avec un motif obligatoire, rend la facture due, garde son numéro et vide la date et le moyen ; fermé à une facture réglée en ligne ou rapprochée de la banque ; un brouillon marqué payé par erreur garde le numéro reçu et devient une facture émise ; tests : ouverture → aucun appel ; payée puis remise à payer → même numéro, annulation, envoi et relance rouverts, indemnité d'un préavis comprise ; réglée en ligne → 422 ; sans motif → 422 ; agent → 403 ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- La facture garde son numéro et ses mentions figées à l'émission : ce n'est pas un avoir.
- Fermé à une facture réglée en ligne, rapprochée de la banque, ou qui a un avoir.

## Delta à produire

- [x] `POST /api/invoices/{invoice}/mark-paid` accepte `paid_at` (au plus tard maintenant) et `payment_method`, facultatifs : le rapprochement et les anciens appels n'en envoient pas.
- [x] `POST /api/invoices/{invoice}/reopen` (`reason`), `InvoiceService::reopen`, `InvoicePolicy::reopen`, `abilities.reopen`, événement de journal `invoice_reopened`.
- [x] Fiche de la facture : feuille `SaisirUnReglement` et geste motivé « Remettre à payer ».
- [x] `EncaissementSaisi::auteurId` lit l'auteur dans `attribute_changes` du journal.

## Critères d'acceptation

- [x] AC1 — Ouvrir la feuille → aucun appel ; date et moyen gardés ; date à venir → 422.
- [x] AC2 — Brouillon payé par erreur, remis à payer → même numéro, facture émise, relance, paiement en ligne et annulation par avoir rouverts.
- [x] AC3 — Facture de l'indemnité d'un préavis → l'annulation du préavis se rouvre et aboutit.
- [x] AC4 — Réglée en ligne, rapprochée, pas payée → 422 ; agent, bailleur, client → 403 ; sans motif → 422.

## Hors périmètre

- Afficher sur la fiche le moyen d'un règlement saisi à la main : gardé en base et au journal, il n'est rendu que pour un paiement en ligne (TCK-3750).

## Notes d'implémentation

- « Envoi rouvert » : hypothèse, la facture est de nouveau à l'état émis (`sent`), payable en ligne ; le geste « Envoyer » reste celui d'un brouillon, puisque la décision dit qu'elle devient une facture émise.
- Elle revient `overdue` si elle avait déjà été relancée et que son échéance est passée, `sent` sinon.
- Aucun avis rectificatif : noter une facture payée n'en envoyait aucun.
- Défaut de P349.01 trouvé ici et corrigé : l'auteur de la saisie se cherchait dans `properties` alors que le journal le garde dans `attribute_changes` ; `collector_id` le masquait. Le test du loyer met désormais un autre `collector_id`.
- Ablation : refus « en ligne » et « rapprochée » retirés, retour `overdue` retiré → 2 rouges sur 20.
- `markPaid` lit `validatedAvecInstants()` : lue par `validated()`, une date à décalage s'écrivait à son heure murale (`InstantRecuConvertiTest`, rouge aux vérifications du lot).
- `aujourdhuiADakar` vit dans `lib/finances/date-d-encaissement` : prise dans `CartesDuBail`, elle faisait charger les textes du bail à la page des paiements (`check:i18n-namespaces`).
