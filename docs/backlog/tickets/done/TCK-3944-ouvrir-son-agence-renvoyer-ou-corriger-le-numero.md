---
id: TCK-3944
title: "Ouvrir son agence : renvoyer le code ou corriger le numéro sans perdre sa saisie"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-340--étapes-dun-parcours-dont-la-preuve-davant-ne-vaut-plus"
tags: [front, onboarding, phone, otp, pistes]
---

## Objectif utilisateur

Un professionnel dont le SMS n'arrive pas, ou qui a mal tapé son numéro, finit d'ouvrir son agence.

## Contexte

Réf : **P340.01** du fichier de pistes. Une fois le code envoyé, l'encadré de vérification ne se rouvrait jamais.

## Décision du porteur (déléguée)

validé (délégué) — l'encadré de vérification d'`EtapePro` reste à sa place, sans reprendre l'écran `EtapeDuNumero` ; sous les cases du code, « Renvoyer le code », avec le compte à rebours du délai rendu par l'API ; à côté du numéro figé, « Modifier », qui rouvre le champ, retire les cases du code et le code saisi, et exige un nouvel envoi ; un renvoi vide le code déjà saisi ; un 429 dit son délai sous le champ ; textes existants d'`onboarding.invite.numero`, aucun texte neuf ; le nom et la ville restent saisis ; l'API ne change pas ; tests : code refusé → renvoi possible une fois le délai passé, et numéro corrigé puis renvoyé, le nom de l'agence toujours saisi

## Contraintes strictes (métier)

- L'API ne change pas, et reste seule source du délai de renvoi (`retry_after`).
- Aucun texte neuf.

## Delta à produire

- [x] L'encadré de vérification de l'étape « professionnel » : renvoi avec compte à rebours, « Modifier », erreur d'envoi sous le champ.
- [x] Tests dans la classe de l'écran.

## Critères d'acceptation

- [x] AC1 — code refusé : une fois le délai passé, un renvoi part et vide le code ; le nom de l'agence reste saisi.
- [x] AC2 — « Modifier » rouvre le champ et retire le code ; le numéro corrigé exige un nouvel envoi.
- [x] AC3 — un 429 dit son délai sous le champ.

## Hors périmètre

- Le refus `phone.already_verified` sur ce même écran (P340.04, TCK-3942).

## Notes d'implémentation

- Le délai de renvoi vaut pour le compte, pas pour le numéro (`PhoneVerificationController::resend`) : après « Modifier », « Recevoir le code » attend encore, et le compte à rebours reste affiché pour le dire.
- « Modifier » prend la place de « Recevoir le code », inutile une fois le code parti.
- Ablation : composant d'avant → 4 rouges sur 18.
- Écran non ouvert au navigateur.
