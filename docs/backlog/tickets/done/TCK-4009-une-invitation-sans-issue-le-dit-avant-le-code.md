---
id: TCK-4009
title: "Une invitation au profil fermé, ou à la fiche déjà liée, le dit avant le code"
status: done
phase: P2
family: back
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
    - "docs/models-spec.md#48-invitation-"
  adr:
    - "docs/adr/0094-l-invitation-se-lit-avant-d-entrer-et-s-accepte-par-code.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-339--refus-que-lapi-connaît-déjà-avant-létape-coûteuse"
tags: [back, invitations, sms, pistes]
---

## Objectif utilisateur

Un invité qui ne peut pas entrer l'apprend en ouvrant son lien, sans recevoir ni saisir de code.

## Contexte

Réf : **P339.02** du fichier de pistes. L'aperçu et la demande de code ne lisaient ni le statut du profil visé, ni le compte déjà lié à la fiche : le SMS partait, puis l'acceptation était refusée en 409.

## Décision du porteur

> une invitation dont le profil n'est ni `draft` ni `active` rend 410 `invitation.token_suspended` à l'aperçu comme à la demande de code, levé si le profil est rétabli ; une fiche liée à un compte dont ni le numéro ni l'e-mail n'est celui de l'invitation rend 410 `invitation.token_revoked` ; états et écrans existants ; aucun code ne part dans ces cas ; les contrôles sous verrou de l'acceptation restent ; tests : agent `suspended`, bailleur `blocked` → 410, aucun SMS, puis 200 une fois rétabli ; fiche liée à un autre compte → 410 ; fiche liée au compte de l'invité → acceptée comme aujourd'hui

## Delta à produire

- `Invitation::profilFerme()` et `Invitation::ficheDUnAutreCompte()`, lus par `InvitationService::lookupActiveInvitation()`.
- `DeferredSmsGuard` : les mêmes règles pour un SMS reporté à la nuit.
- Tests : `AcceptationNActiveQueLeBrouillonTest`, `InvitationDuLocataireTest`.

## Critères d'acceptation

- [x] Agent `suspended`, bailleur `blocked` → 410 `invitation.token_suspended` à l'aperçu et au code, aucun SMS.
- [x] Profil rétabli → aperçu 200 et code envoyé.
- [x] Fiche liée à un autre compte → 410 `invitation.token_revoked`, aucun SMS.
- [x] Fiche liée au compte de l'invité, par son adresse ou son numéro → lien ouvert, acceptation 200.
- [x] Profil suspendu ou fiche liée après la lecture du lien → 409 sous verrou, invitation intacte.

## Hors périmètre

- Le rappel automatique, qui part encore vers une invitation dont le profil est fermé.
- L'écran : les deux états existent déjà.

## Notes d'implémentation

- L'acceptation lit la même règle que l'aperçu : elle rend donc aussi 410. Les 409 ne restent que pour une course, éprouvée en acceptant une invitation lue avant la suspension.
- Le compte de l'invité se reconnaît à l'adresse ou au numéro, vérifiés ou non : l'acceptation exige ensuite la preuve, comme avant.
- Ablations : les deux règles neutralisées → 7 rouges ; toute fiche liée tenue pour celle d'un autre → 2 rouges.
