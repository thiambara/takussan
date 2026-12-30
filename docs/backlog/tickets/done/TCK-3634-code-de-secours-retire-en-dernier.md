---
id: TCK-3634
title: "Le code de secours ne se retire qu'une fois la suppression du compte acceptée"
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
tags: [back, auth, 2fa, compte, pistes]
---

## Objectif utilisateur

Une demande de suppression refusée à cause d'un bail en cours ne coûte plus un code de secours, qui ne se remplace pas.

## Contexte

Réf : **P308.04** du fichier de pistes. Le code de secours était retiré du compte dès sa vérification, avant que les obligations soient jugées. ADR-0033, amendement du 2026-12-25, point 3.

## Décision du porteur

> le code de secours est vérifié sans être retiré, les obligations sont jugées ensuite, et il n'est retiré qu'en dernier, avec le code e-mail ; les obligations ne se montrent toujours pas à qui n'a pas prouvé le second facteur ; tests : bail en cours → 422 `obligations`, le code de secours est toujours là ; bail terminé → même code accepté puis retiré ; code faux → aucune obligation rendue ; spec : ADR-0033 § 5, amendée par la session

## Contrat de données

`POST /api/auth/me/deletion-request` garde ses réponses : 422 `two_factor_code`, puis 422 `obligations`.

## Contraintes strictes (métier)

- Les obligations ne se montrent pas à qui n'a prouvé que le mot de passe.
- Un code de secours ne sert qu'une fois, deux demandes simultanées comprises.

## Delta à produire

- [x] `TwoFactorService::recoveryCodeHolds()` vérifie sans retirer ; la demande de suppression retire en dernier, juste avant le code e-mail.
- [x] `TwoFactorService::verifyRecoveryCode()` juge et retire sur la ligne relue sous verrou.

## Critères d'acceptation

- [x] AC1 — Bail en cours : 422 `obligations`, le code de secours est toujours là.
- [x] AC2 — Bail terminé : le même code est accepté, puis retiré.
- [x] AC3 — Code faux : aucune obligation rendue.
- [x] AC4 — Code pris par une autre demande entre les deux temps : 422, aucune suppression.

## Hors périmètre

- Un TOTP accepté avant un refus reste marqué servi : un neuf paraît 30 s plus tard.

## Notes d'implémentation

- Ablations : retirer dès la vérification → 2 rouges ; juger le retrait sur le modèle déjà chargé → 1 rouge (la course).
- Séparer vérifier et retirer ouvrait une fenêtre : le retrait relit donc la ligne. Le verrou est `FOR NO KEY UPDATE`, celui que l'`UPDATE` suivant prenait déjà : l'ordre des verrous (bien avant `users`) ne change pas pour l'invitation ni la réclamation.
