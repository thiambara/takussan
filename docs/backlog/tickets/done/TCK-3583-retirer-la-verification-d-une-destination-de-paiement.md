---
id: TCK-3583
title: "L'agence retire la vérification d'une destination de paiement, et lit qui l'a vérifiée"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-594]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#78-payoutmethodverification-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-293--contrôles-à-deux-personnes-quand-lune-des-deux-nest-plus-là"
tags: [api, front, payouts, pistes]
---

## Objectif utilisateur

Une agence qui ne se fie plus à une destination vérifiée, celle d'un membre parti par exemple, arrête les paiements vers elle.

## Contexte

Réf : **P293.07** du fichier de pistes. Une route vérifiait, aucune ne revenait dessus, et le personnel ne lisait pas qui avait vérifié.

## Décision du porteur

> un geste « Retirer la vérification », pour qui peut vérifier, dans l'espace ouvert, confirmé et journalisé ; la destination redevient non vérifiée et le paiement rend 422 `payout.unverified_destination` ; le personnel lit le nom du vérificateur, le titulaire non ; rien ne tombe d'office au départ d'un membre ; tests : retirée → paiement 422, vérifiée de nouveau → payable selon le délai existant, sans la capacité → 403 ; spec : ADR-0039, écrite ou amendée par la session

L'amendement est écrit : ADR-0039, 2026-12-24, point 7.

## Contraintes strictes (métier)

- Le retrait ne vaut que pour l'agence de l'espace ouvert ; les vérifications des autres agences restent.
- Même droit que vérifier (`PayoutMethodPolicy::verify`), second facteur et step-up compris.
- Le journal ne porte jamais le numéro du compte.
- Le titulaire ne lit pas le nom du vérificateur.

## Delta à produire

- [x] `DELETE /api/payout-methods/{payoutMethod}/verification` (`PayoutMethodController::unverify`, `PayoutMethodService::unverify`).
- [x] Activité `payout_method_unverified`, rattachée à l'agence, famille `money`, libellée dans le journal.
- [x] `verified_by` (`id`, `name`) sur la destination lue par le personnel, et dans la préparation d'un reversement.
- [x] Préparation : « Vérifiée par … » et « Retirer la vérification », avec confirmation.
- [x] Tests : `PayoutMethodTest`, `PayoutStepUpTest`, `CreatePayoutDialog.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Vérification retirée → paiement 422 `payout.unverified_destination`, même déjà approuvé.
- [x] AC2 — Vérifiée de nouveau → payable, sauf par son vérificateur dans les 24 h.
- [x] AC3 — Sans `payouts.create`, d'une autre agence, ou titulaire → 403, et la vérification reste.
- [x] AC4 — Le retrait est journalisé une fois ; le rejouer ne change rien et n'écrit rien.
- [x] AC5 — Le personnel lit le nom du vérificateur, le titulaire non.
- [x] AC6 — L'écran demande confirmation avant de retirer.

## Hors périmètre

- Faire tomber les vérifications au départ d'un membre : écarté par la décision.

## Notes d'implémentation

- Retirer porte les mêmes gardes que vérifier, step-up compris : « pour qui peut vérifier », et un jeton volé n'arrête pas les paiements d'une agence.
- Rejoué sans vérification à retirer : 200, rien de changé, rien au journal. La ligne est lue sous verrou, deux retraits simultanés n'écrivent qu'une trace.
- L'agence du journal vient de `properties.agency_id` : une destination n'a pas d'`agency_id`, et la ligne serait sinon invisible à l'agence.
- À l'écran, la destination retirée ne reste pas choisie : la création citerait sinon une destination qui ne se paie plus.
- Les textes `wo` portent le français (wolof en pause).
- Ablations, au moins un rouge chacune : suppression, borne à l'agence, agence du journal, retrait rejoué, policy, nom rendu au titulaire, nom absent de la préparation, step-up, désélection, confirmation. La désélection restait verte d'abord : une destination présélectionnée tombe d'elle-même ; le test la choisit donc à la main.
