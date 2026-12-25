---
id: TCK-3642
title: "Le code d'un assistant d'accueil ne se consomme qu'avec sa transaction, et une relance refusée ne compte pas dans le plafond de l'agence"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-308--codes-et-compteurs-consommés-avant-un-geste-qui-échoue"
tags: [back, onboarding, otp, invitation, pistes]
---

## Objectif utilisateur

Une panne à la fin d'un assistant laisse le même code servir, et une relance refusée ne coûte aucune place du plafond de SMS.

## Contexte

Réf : **P308.07** du fichier de pistes. Les quatre assistants consommaient le code avant leur transaction ; la relance prenait sa place avant le verrou qui peut la refuser. ADR-0033, amendement du 2026-12-25, points 1, 5 et 6.

## Décision du porteur

> (1) les quatre assistants d'accueil ne consomment le code qu'une fois leur transaction réussie, l'usage unique restant tenu ; (2) la relance d'une invitation ne prend sa place dans le plafond de l'agence qu'une fois acceptée sous le verrou ; (3) le plafond global de 2 000 codes par jour ne change pas : il compte les tentatives, et l'ADR le dit ; tests : panne pendant l'assistant → le même code passe au second essai, pour chacun des quatre ; relance refusée → compteur inchangé ; spec : ADR-0033 § 6, amendée par la session

## Contrat de données

Réponses inchangées : 422 sur `phone_otp.code`, 422 `status`, 429 `invitation.sms_daily_cap_reached`.

## Contraintes strictes (métier)

- Usage unique tenu : le code est retenu pendant la transaction, et mort après.
- Le plafond de l'agence refuse toujours avant toute écriture.

## Delta à produire

- [x] `PhoneVerificationService::withAccountCode()`, lue par les quatre assistants, remplace leurs quatre copies de `verifyOtp()`.
- [x] `InvitationService::resend()` prend la place du plafond sous le verrou, une fois la relance acceptée.
- [x] Plafond global de 2 000 codes par jour : rien à changer, l'ADR dit qu'il compte les tentatives.

## Critères d'acceptation

- [x] AC1 — Panne à la dernière écriture, pour chacun des quatre assistants : 500, rien d'écrit, le même code passe au second essai, puis ne sert plus.
- [x] AC2 — Relance révoquée sous le verrou : 422, compteur inchangé, aucun SMS.

## Hors périmètre

- La première invitation par SMS prend toujours sa place avant sa transaction : aucun refus ne suit, la décision ne nomme que la relance.

## Notes d'implémentation

- Ablations : consommer avant le geste → 4 rouges ; ne jamais consommer → 4 ; ancienne place du plafond → 1.
- Le refus sous verrou se provoque sur `TransactionBeginning` : avant ce point, la garde d'entrée refuserait déjà sans rien compter.
