---
id: TCK-3702
title: "Payer le prestataire d'une facture refacturée au bailleur"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#77-serviceproviderbill-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-314--décisions-du-personnel-que-rien-ne-permet-de-reprendre"
tags: [front, payments, pistes]
---

## Objectif utilisateur

L'agence paie le prestataire d'une intervention, que la dépense soit ou non refacturée au bailleur.

## Contexte

Réf : **P314.02** du fichier de pistes. L'imputation retient le montant au bailleur et ne paie personne. L'écran cachait pourtant « Payer le prestataire » sur toute facture refacturée, et la disait « imputée » avant qu'un reversement l'ait prise. TCK-3135 avait laissé le choix au porteur.

**Décision du porteur** : validé — « Payer le prestataire » s'affiche dès que `abilities.pay` est vrai, facture refacturée comprise ; la fiche ne dit « imputée » que si `imputed_payout_id` est posé, et « à retenir » sinon ; aucune règle de paiement ne change dans l'API ; tests : refacturée non imputée → bouton et « à retenir » ; imputée → « imputée » ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/service-provider-bills?include=abilities` : `abilities.pay`, `rechargeable_to_landlord`, `imputed_payout_id`, déjà servis.
- `POST /api/service-provider-bills/{id}/pay`, inchangé.

## Contraintes strictes (métier)

- Aucune règle de paiement ne change dans l'API.
- Le bouton suit `abilities.pay`, et rien d'autre.

## Delta à produire

- [x] « Payer le prestataire » dès que `abilities.pay` est vrai.
- [x] « Imputée » si `imputed_payout_id` est posé, « À retenir sur un reversement du bailleur » sinon ; texte `fr` et `en`, français en `wo`.

## Critères d'acceptation

- [x] AC1 — Refacturée non imputée : bouton présent, « à retenir ».
- [x] AC2 — Imputée : bouton présent, « imputée ».
- [x] AC3 — Payée et refacturée : la mention reste, sans bouton.

## Hors périmètre

- Toute règle de l'API sur le paiement ou l'imputation.

## Notes d'implémentation

- La mention vaut aussi pour une facture `paid` : payer d'abord devient possible, et la somme reste alors à retenir (`CHARGED_TO_LANDLORD_STATUSES`).
- Ablations : condition sur `rechargeable_to_landlord` remise → 2 rouges ; mention toujours « imputée » → 2 rouges.
