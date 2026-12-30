---
id: TCK-3661
title: "L'administrateur d'une agence qui n'a plus que des bailleurs efface son compte sans leur donner l'agence"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3657]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
    - "docs/features.md#21-authentification--comptes"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-313--dernier-administrateur-dune-agence-compté-sans-lire-sil-peut-agir"
tags: [back, account, agency, pistes]
---

## Objectif utilisateur

L'administrateur d'une agence sans autre personnel efface son compte, sans devoir d'abord donner toute l'agence à un bailleur.

## Contexte

Réf : **P313.06** du fichier de pistes. L'amendement du 2026-10-24 d'ADR-0048 (points 1 et 3) ne retient la demande que s'il reste du personnel actif. Le code comptait aussi les bailleurs, selon la définition « membre actif » de TCK-2166.

## Delta à produire

- [x] `ErasedAgencyAdmin` : l'obligation de succession ne compte que les administrateurs et les agents actifs.
- [x] Tests dans `EffacementAdminDAgenceTest`.

## Critères d'acceptation

- [x] AC1 — Agence `standard` avec un bailleur et un agent suspendu : aucune obligation de succession, agence `inactive` à l'exécution.
- [x] AC2 — La même, suspendue par la plateforme : elle reste `suspended`, et le bailleur reçoit toujours 423.
- [x] AC3 — Un agent actif reste : l'obligation tient (cas de TCK-2166, inchangé).

## Hors périmètre

- Les obligations de baux, de loyers et de reversements, inchangées.
- Un personnel actif dont le compte est bloqué par la plateforme (P313.03, à valider).

## Notes d'implémentation

- Ablation : les bailleurs de nouveau comptés → AC1 et AC2 rouges.
