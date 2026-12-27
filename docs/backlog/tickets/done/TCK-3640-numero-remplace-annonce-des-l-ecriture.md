---
id: TCK-3640
title: "Le remplacement d'un numéro vérifié s'annonce dès l'écriture, et un refus avant l'écriture ne consomme pas la preuve"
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
tags: [back, auth, telephone, otp, pistes]
---

## Objectif utilisateur

L'ancien titulaire d'un numéro l'apprend même si le SMS au nouveau numéro échoue, et un délai ou un quota atteint ne coûte pas la preuve.

## Contexte

Réf : **P308.06** du fichier de pistes. L'avis suivait l'envoi : sur un 503, le numéro était déjà remplacé, et le second essai ne voyait plus de remplacement. ADR-0033, amendement du 2026-12-25, point 4.

## Décision du porteur

> le numéro reste écrit quand le SMS échoue (TCK-2197 inchangé), et l'ancien titulaire est prévenu une fois, dès l'écriture : un SMS à l'ancien numéro et l'avis au compte, même si le SMS au nouveau numéro ne part pas ; le délai, le quota et l'adresse se jugent avant de consommer la preuve, sans rien révéler à qui n'a pas de preuve juste ; tests : 503 puis réussite → un seul SMS et un seul avis ; 429 → la même preuve sert encore ; spec : ADR-0033, amendée par la session

## Contrat de données

Codes de réponse inchangés pour `POST /api/auth/phone/send-otp`, `POST /api/auth/phone/resend`, `PUT /api/auth/profile` et `PATCH /api/me`.

## Contraintes strictes (métier)

- Le numéro reste écrit quand le SMS échoue (TCK-2197).
- Sans preuve juste, ni délai, ni quota, ni refus d'adresse ne se dit : 403 `phone.change_requires_proof`.

## Delta à produire

- [x] `PhoneChangeGuard::authorize()` reçoit ce qui peut encore refuser et l'écriture : la preuve est réservée pendant, consommée au succès, rendue sur un refus.
- [x] `send-otp` prévient dès l'écriture ; `PUT /auth/profile` juge l'adresse vérifiée avant de consommer la preuve.

## Critères d'acceptation

- [x] AC1 — 503 (plafond du jour, ou fournisseur en panne) puis réussite : un seul SMS à l'ancien numéro, un seul avis.
- [x] AC2 — Délai, quota ou adresse refusés : le même code sert encore.
- [x] AC3 — Code faux : 403 identique, quel que soit l'obstacle.

## Hors périmètre

- `PATCH /api/me` n'a aucun refus après la preuve : inchangé.

## Notes d'implémentation

- Ablations : avis retiré → 4 rouges ; code consommé avant le geste → 3 rouges.
- `test_le_plafond_global_n_annonce_pas_un_remplacement` affirmait l'ancienne règle : remplacé par le cas « annoncé une seule fois ».
