---
id: TCK-3172
title: "Lire le dossier KYC d'une agence ne le crée plus"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#42-kycdossier-"
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-254--console-super-admin-refondue-et-impersonation"
tags: [api, kyc, impersonation, pistes]
---

## Objectif utilisateur

Ouvrir le dossier KYC d'une agence, depuis la console ou sous impersonation, ne laisse aucune écriture derrière soi.

## Contexte

Réf : **P254.01** du fichier de pistes.

**Décision du porteur** : « les deux `GET` du dossier KYC ne créent rien : sans dossier enregistré, ils rendent la même forme avec un `id` nul, et rien n'entre au journal des consultations ; le dossier naît au premier envoi de pièce ou à la soumission, et c'est alors que l'agence paraît dans « À compléter » ; garde : le balayage d'impersonation rougit sur toute écriture hors `personal_access_tokens` »

## Contrat de données

- `GET /api/agencies/{agency}/kyc` et `GET /api/admin/agencies/{agency}/kyc` : même forme ; sans dossier, `id`,
  `created_at` et `updated_at` nuls, `status: pending`, aucune pièce. Aucun changement de schéma.

## Contraintes strictes (métier)

- Aucune écriture par un `GET` sous impersonation, hors `personal_access_tokens` (ADR-0055 § 3).
- Une consultation d'un dossier enregistré reste journalisée (ADR-0044 § 4).

## Delta à produire

- [x] `KycWorkflowService::readDossierForAgency()`, lu par les deux `GET`.
- [x] `KycDossier.id` nullable côté front, la file gardant un `id` obligatoire.
- [x] Garde d'écriture dans `ImpersonationReadSweepTest` ; cas dans `KycWorkflowTest`.

## Critères d'acceptation

- [x] AC1 — Agence sans dossier : les deux `GET` rendent 200, `data.id` nul, les mêmes clés qu'un dossier `pending`.
- [x] AC2 — Ces lectures n'ajoutent ni dossier, ni activité, ni unité à `meta.counts.pending`.
- [x] AC3 — Le premier envoi de pièce crée le dossier, et l'agence entre alors dans « À compléter ».
- [x] AC4 — Le balayage d'impersonation rougit sur une lecture qui insère, met à jour ou supprime.

## Hors périmètre

- Les dossiers `pending` déjà nés d'une lecture : aucune donnée n'est réécrite.
- L'ouverture d'une agence par soi-même (`OwnAgencyOpeningService`), qui ouvre son dossier par une écriture.

## Notes d'implémentation

- Sans le correctif, le balayage nomme `GET api/agencies/{agency}/kyc : kyc_dossiers` et `: activity_log`, et le cas de
  `KycWorkflowTest` rend un `id` au lieu de `null`.
- La route de la console n'est pas dans le balayage (`api/admin/*` est refusé sous impersonation) : c'est
  `KycWorkflowTest` qui la garde.
