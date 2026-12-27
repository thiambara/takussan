---
id: TCK-4007
title: "Une obligation refuse le code d'effacement avant l'envoi"
status: done
phase: P2
family: applicatif
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#1-user"
  adr:
    - "docs/adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-339--refus-que-lapi-connaît-déjà-avant-létape-coûteuse"
tags: [back, front, compte, effacement, pistes]
---

## Objectif utilisateur

Une personne sans mot de passe apprend ce qui retient la suppression de son compte avant de recevoir et de saisir un code.

## Contexte

Réf : **P339.01** du fichier de pistes. `POST /api/auth/me/deletion-request/step-up` ne lisait pas les obligations : le SMS partait, puis la demande était refusée. ADR-0033, amendement du 2026-12-26.

## Décision du porteur

> pour un compte qui se prouve par code, `step-up` refuse avant l'envoi quand une obligation retient l'effacement, par un code propre qui ne donne que les natures en cause (bail, paiement, réservation, reversement), sans référence, nom ni montant ; la liste complète et son contrôle restent après la preuve ; amendement d'ADR-0033 ; tests : locataire d'un bail en cours → refus, aucun SMS, natures seules dans la réponse ; sans obligation → 202 et un SMS ; obligation née entre le code et la demande → 422 `obligations` comme aujourd'hui ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- `AccountDeletionController::sendStepUpCode()` : 422 `account_deletion.step_up_obligations` et `natures`, avant l'envoi.
- `App\Services\Account\NaturesDesObligations` : la nature de chaque obligation.
- Dialogue de suppression : les natures en cause, en `fr` et `en`, texte français en `wo`.
- Tests : `AccountDeletionStepUpTest`, `AccountDeletionSection.test.tsx`, `account-deletion.test.ts`.

## Critères d'acceptation

- [x] Locataire d'un bail en cours → 422, aucun SMS, `natures: [lease]`, sans référence.
- [x] Bail terminé → 202 et un SMS, sans attendre de délai de renvoi.
- [x] Obligation née après l'envoi du code → 422 `obligations`, liste complète.
- [x] L'écran nomme les natures et n'annonce aucun code.

## Hors périmètre

- Un compte à mot de passe : ses obligations se disent après sa preuve, comme avant.

## Reste à faire

dire avant l'envoi qu'une succession d'administrateur due retient la suppression ; la décision ne nomme que quatre natures, donc seule en cause elle laisse encore partir le code et se dit après la preuve

## Notes d'implémentation

- Le code `account_deletion.has_obligations` existe déjà : c'est le refus de la console, qui rend la liste complète. Celui-ci est distinct pour que les deux ne se confondent pas.
- Ablation : le contrôle retiré du contrôleur, le test du refus rougit (202 au lieu de 422).
- « Obligation née entre le code et la demande » : tenu par `test_step_up_code_is_not_burnt_when_obligations_block_the_deletion`, déjà là.
