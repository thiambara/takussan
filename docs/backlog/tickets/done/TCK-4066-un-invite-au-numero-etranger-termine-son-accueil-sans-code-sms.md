---
id: TCK-4066
title: "Un invité au numéro étranger termine son accueil sans code SMS"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md"
  adr:
    - "docs/adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-366--un-numéro-quaucun-code-sms-natteint"
tags: [api, front, onboarding, telephone, pistes]
---

## Objectif utilisateur

Une personne invitée par e-mail, dont le pays n'est pas servi par nos SMS, entre dans son espace.

## Contexte

Réf : **P366.01**, **P366.02**, **P366.03** du fichier de pistes. L'accueil exigeait un code que l'API refusait d'envoyer : le profil restait en brouillon.

## Contraintes strictes (métier)

- Le numéro n'est jamais marqué vérifié sans code.
- L'hôte qui s'inscrit seul garde l'obligation du code.
- Les indicatifs servis restent un réglage.

## Delta à produire

- [x] `PhoneVerificationService::codeImpossible()` et `withAccountCode(invite: true)` pour les trois accueils d'invité.
- [x] « Continuer sans code » à l'étape du numéro.
- [x] Refus qui nomme les indicatifs servis, au profil et pour le numéro secondaire.
- [x] `phone_code_available` sur le compte, lu par « À régler ».

## Critères d'acceptation

- [x] AC1 — Invité au numéro étranger avec e-mail → profil actif, numéro non vérifié.
- [x] AC2 — Même invité sans e-mail, ou au numéro servi → code exigé.
- [x] AC3 — Profil au numéro étranger → aucune ligne « À régler » pour ce numéro.

## Hors périmètre

- Publier une annonce demande toujours un numéro vérifié.
- Servir d'autres pays se règle par `SMS_OTP_ALLOWED_COUNTRY_CODES`, un coût que le porteur décide.
