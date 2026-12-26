---
id: TCK-4012
title: "L'agence voit ce qu'un bailleur doit encore après un remboursement, et le solde à la main"
status: done
phase: P1
family: feature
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
    - "docs/models-spec.md#28-payout-"
    - "docs/models-spec.md#107-payoutclawback-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-346--ce-quun-amendement-dadr-chiffre-ou-nomme-et-que-le-code-livré-ne-tient-pas"
tags: [payments, payouts]
---

## Objectif utilisateur

L'agence lit ce qu'un bailleur doit encore quand aucun reversement ne l'absorbe, et enregistre qu'il l'a réglé autrement.

## Contexte

Réf : **P346.04** du fichier de pistes, `validé`. Les colonnes du solde à la main existaient, sans rien pour les écrire, et la préparation rendait une reprise de 0 à un bailleur qui devait 135 000 F.

## Décision du porteur

> l'agence voit et solde une reprise qu'aucun reversement n'absorbe, selon ADR-0039 (amendement du 2026-10-24, point 2.9) : le reste dû est rendu par la préparation des reversements du bailleur, et une liste des reprises en cours de l'agence le rend aussi ; le geste de solde est réservé à `payouts.create`, sous le second facteur de l'agence, avec une note obligatoire, sous verrou et journalisé ; refus 422 tant qu'un reversement pas encore `completed` porte une imputation ; tests : dette sans pièce → reste dû rendu ; soldée → plus imputée ni due ; imputation ouverte → 422 ; sans note → 422 ; sans la capacité, ou autre agence → refus ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/payouts/preparation` : `clawback_outstanding`, tout ce que le bailleur doit encore, imputé par ce calcul ou non
- `GET /api/payout-clawbacks` : les reprises en cours de l'agence du profil actif, paginées, de la plus ancienne à la plus récente, avec `remaining`, `held_by_payout` et `abilities.settle`
- `POST /api/payout-clawbacks/{id}/settle` : `note` obligatoire ; 422 `payout.clawback_held`, 422 `payout.clawback_not_due`, 403 pour sa propre dette, 404 d'une autre agence

## Delta à produire

- [x] `App\\Services\\Payout\\ReprisesEnCours` : la liste et le solde, sous verrou, journalisé (`payout_clawback_settled`)
- [x] `ProtectedActions::AGENCY_TWO_FACTOR` : le geste, sans step-up
- [x] Écran : la section « Reprises en cours » au-dessus des reversements (`/app/payments` et « Argent »), son dialogue de solde, et la dette dite dans la préparation

## Critères d'acceptation

- [x] Dette sans pièce : le reste dû est rendu par la préparation et par la liste
- [x] Soldée : ni due, ni imputée au reversement suivant
- [x] Reversement pas encore versé qui l'impute : 422, puis 200 une fois annulé
- [x] Sans note : 422 ; sans la capacité : 403 ; autre agence : 404

## Hors périmètre

- Rouvrir une reprise soldée : l'ADR ne le prévoit pas, le dialogue le dit
- La description du modèle dans `docs/models-spec.md` § 107 : `/sync-specs`

## Notes d'implémentation

- Le solde verrouille l'agence AVANT la reprise, comme la création d'un reversement : le journal touche ensuite la ligne de l'agence, et l'ordre inverse ferait un cycle.
- Le bailleur qui est aussi du personnel ne solde pas sa propre dette : la règle de `PayoutPolicy::update`.
- Ablations API : sans le refus « retenue », sans l'agence dans la recherche, sans `settled_at`, sans le refus du bénéficiaire → 1, 1, 2 et 1 rouges. Écran : capacité, note, `abilities.settle` et dette de la préparation → 4 rouges.
- Pas de modèle Eloquent : `check-models-spec` exigerait la spec.
