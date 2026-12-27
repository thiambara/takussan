---
id: TCK-3266
title: "Un relevé bancaire dont le fichier ne s'écrit pas se ré-importe"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#40-bankstatement-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-272--ligne-sans-fichier-fichier-perdu--ce-qui-reste-quand-le-disque-des-médias-échoue"
tags: [comptabilite, medias, back, pistes]
---

## Objectif utilisateur

L'agence dont le relevé bancaire n'a pas pu s'enregistrer renvoie le même fichier et l'importe.

## Contexte

Réf : **P272.02** du fichier de pistes. Le relevé était validé en base avant le rangement du fichier : en panne, il restait `processing`, sans job, et le même fichier était refusé comme déjà importé. TCK-593 et TCK-932 ont fermé la même impasse pour un import raté et pour un job tué.

## Contrat de données

- `POST /api/agencies/{agency}/bank-statements` : réponses inchangées.

## Contraintes strictes (métier)

- Un relevé sans fichier n'existe pas ; un relevé que le job trouve sans média passe `failed`.
- Le relevé `failed` qu'un ré-import remplace, et son fichier, restent tant que le nouveau n'est pas rangé.

## Delta à produire

- [x] `BankStatementController::store()` : le fichier dans la transaction du relevé, le job après.
- [x] `ParseBankStatementJob::handle()` : `failed` sans média.

## Critères d'acceptation

- [x] AC1 — Disque en panne : ni relevé, ni média, ni job ; le même fichier passe ensuite (202).
- [x] AC2 — Ré-import en panne d'un relevé `failed` : l'ancien et son fichier restent ; réussi, ils partent.
- [x] AC3 — Relevé sans média : `failed`.

## Hors périmètre

- Rejouer les relevés restés `processing` en base : rien ne remet leur job en file.

## Notes d'implémentation

- L'ancien relevé se supprime par `deletePreservingMedia()` dans la transaction, son fichier après le commit et la mise en file : supprimé dedans, son fichier partait même quand la base revenait en arrière.
- Ablation : correctif retiré → 3 rouges.
