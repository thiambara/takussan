---
id: TCK-3632
title: "Une réclamation d'annonces refusée sous verrou rend le code"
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
tags: [back, radar, telephone, pistes]
---

## Objectif utilisateur

L'annonceur dont une annonce part pendant qu'il confirme la décoche et confirme avec le même code.

## Contexte

Réf : **P308.03** du fichier de pistes. `RadarClaims::confirm()` consommait le code en tête de transaction, puis rejugeait les annonces sous verrou : le refus défaisait tout, sauf le code. ADR-0033, amendement du 2026-12-25, point 1.

## Décision du porteur

> le code est vérifié en tête et consommé seulement une fois la réclamation validée en base, l'usage unique restant tenu face à deux confirmations simultanées ; à livrer avec P308.01, même `PhoneLoginService::authenticate` ; tests : annonce partie entre-temps → 409, puis le même code avec l'annonce restante → accepté ; deux confirmations simultanées → une seule réussit ; spec : ADR-0033 § 5, amendée par la session

## Contrat de données

`POST /api/radar/claims/{jeton}/confirm` garde ses réponses.

## Contraintes strictes (métier)

- Le code est vérifié en tête : aucun refus sous verrou ne se montre à qui n'a pas le code.
- Deux confirmations simultanées avec le même code : une seule réussit.

## Delta à produire

- [x] `PhoneLoginService::checkCode()` (compte connecté) consomme à la validation de la transaction, comme `authenticate()` (compte neuf ou du Radar, TCK-3630).

## Critères d'acceptation

- [x] AC1 — Une annonce partie entre-temps : 409, puis le même code avec l'annonce restante est accepté, compte neuf comme titulaire connecté.
- [x] AC2 — Une seconde vérification pendant la confirmation est refusée (422).
- [x] AC3 — La réclamation réussie a consommé le code.

## Hors périmètre

- L'écran ne change pas : il garde déjà le code saisi après un refus.

## Notes d'implémentation

- Le cas du compte neuf était déjà vert après TCK-3630, qui partage `CodeReserve` ; celui du titulaire connecté était rouge jusqu'ici.
- Ablations : consommer tout de suite au lieu d'attendre le COMMIT → 2 rouges ; ne pas rendre le code au ROLLBACK → 2 rouges.
- Le geste concurrent se joue sur `TransactionBeginning` : `DB::listen` passe après la lecture sous verrou, trop tard pour cette course.
