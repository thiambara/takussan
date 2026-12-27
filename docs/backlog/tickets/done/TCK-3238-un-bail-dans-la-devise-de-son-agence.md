---
id: TCK-3238
title: "Un bail se crée dans la devise de son agence, et le formulaire ne la propose plus"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-268--sommes-dargent-qui-ignorent-la-devise"
tags: [api, front, baux, devises, pistes]
---

## Objectif utilisateur

L'agence ne crée plus un bail en euros dont les loyers ne pourraient jamais être reversés.

## Contexte

Réf : **P268.03** du fichier de pistes. Le formulaire offrait quatre devises et l'API les acceptait toutes ; le reversement, lui, prend toujours celle de l'agence.

## Décision du porteur

validé — une agence travaille dans une seule devise : créer ou modifier un bail dans une autre devise que celle de son agence (celle du bien, sans agence) est refusé par 422 `lease.currency_mismatch`, et le formulaire ne propose plus de choix de devise ; message, en `fr` : « Le bail doit être dans la devise de l'agence. », en `en` : « The lease must be in the agency's currency. », et le texte français en `wo` ; un bail déjà enregistré dans une autre devise reste lisible et modifiable tant que sa devise ne change pas ; tests : création et modification en EUR dans une agence en XOF → 422, sans devise → celle de l'agence ; spec : `docs/features.md` et ADR-0039, amendée par la session

## Delta à produire

- [x] `App\Services\Lease\DeviseDuBail` : la règle, lue par la création, l'aperçu du contrat, le préremplissage et `PATCH /api/leases/{id}`.
- [x] 422 `lease.currency_mismatch` dans les trois langues ; sans devise, celle de l'agence.
- [x] Le formulaire n'a plus de choix de devise, ne l'envoie plus, et dit ses montants dans la devise rendue par `leases/defaults`.

## Critères d'acceptation

- [x] AC1 — Création et aperçu en EUR dans une agence en XOF : 422, aucun bail écrit.
- [x] AC2 — Sans devise : celle de l'agence ; sans agence, celle du bien.
- [x] AC3 — Un bail resté en EUR se lit et se modifie ; `PATCH` vers une autre devise : 422.
- [x] AC4 — Le formulaire ne montre aucun champ « Devise » et n'envoie pas `currency`.

## Hors périmètre

- Renouveler un bail resté dans une autre devise garde celle du bail d'origine.
- `docs/features.md` et l'ADR-0039 : ce qu'il en reste à écrire revient au porteur.

## Notes d'implémentation

- La devise ne se réécrit pas par `PATCH` : elle se juge puis se retire des données écrites, comme avant où elle était ignorée.
- Un prix affiché dans une autre devise que celle de l'agence ne préremplit plus le loyer : « 300 000 F » serait devenu « 300 000 € ». De même pour les montants repris d'une candidature.
- Un brouillon de formulaire enregistré avant ce ticket porte encore `currency` : la reprise l'ignore.
- Deux tests de `CommissionLedgerTest` créaient un bail en EUR dans une agence en XOF ; l'agence y passe désormais en EUR.
- Avant correctif : 6 rouges sur 6 côté API.
