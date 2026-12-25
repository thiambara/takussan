---
id: TCK-3704
title: "« Refacturer au bailleur » part de la facture et se corrige après la validation"
status: done
phase: P2
family: applicatif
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
tags: [back, front, payments, pistes]
---

## Objectif utilisateur

Une dépense d'intervention est supportée par qui doit la supporter, même si l'agence s'est trompée en validant la facture.

## Contexte

Réf : **P314.03** du fichier de pistes. La facture naît refacturable, mais l'écran montrait la case décochée et envoyait `false` si on n'y touchait pas. Une fois validée, plus aucune route ne changeait le choix.

**Décision du porteur** : validé — l'écran de validation part de la valeur « Refacturer au bailleur » de la facture ; elle reste modifiable après la validation, par qui peut valider, tant qu'aucun reversement ne l'impute, avec une ligne de journal ; tests : modification avant imputation → le reversement suivant la suit ; après imputation → 409 ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `POST /api/service-provider-bills/{id}/recharge` avec `{rechargeable_to_landlord: bool}`, la fiche en réponse.
- `abilities.recharge` sur la fiche et la liste.

## Contraintes strictes (métier)

- Qui peut valider : la capacité `payouts.create` dans l'agence de la facture, jamais le prestataire de cette facture.
- Imputée à un reversement au bailleur → 409. Ni validée ni payée → 422.

## Delta à produire

- [x] Route, FormRequest et geste `recharge`, sous le verrou de la facture.
- [x] Ligne d'audit `service_provider_bill.recharge_changed`, avec l'ancienne et la nouvelle valeur.
- [x] À l'écran, la case part de la valeur de la facture ; « Ne plus refacturer au bailleur » ou « Refacturer au bailleur » ensuite.

## Critères d'acceptation

- [x] AC1 — Validée sans refacturer, puis corrigée : la facture entre dans le reversement suivant.
- [x] AC2 — Imputée : 409, et la valeur ne change pas.
- [x] AC3 — Prestataire de la facture, personnel sans `payouts.create`, agence voisine : 403.
- [x] AC4 — Sans toucher la case, « Valider » garde la valeur de la facture.

## Hors périmètre

- Changer le montant d'une facture validée.

## Notes d'implémentation

- Un reversement au **prestataire** ne fige pas le choix, et une facture `paid` se corrige aussi : seul `imputed_payout_id` compte, et la préparation du reversement au bailleur prend le même verrou.
- Annuler le reversement au bailleur vide `imputed_payout_id` : la facture redevient corrigeable.
- Le même choix envoyé deux fois rend 200 sans seconde ligne d'audit.
- Ablations : garde du 409 retirée → 1 rouge ; `abilities.recharge` sans l'imputation → 1 rouge ; case repartant de `false` → 1 rouge.
