---
id: TCK-3711
title: "Payer, solder ou annuler une commission exige d'être du personnel de l'agence"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#98-agencyadminprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-311--rôle-personnalisé-de-bailleur-ou-de-prestataire-qui-porte-des-capacités-du-personnel"
tags: [backend, permissions, commissions, pistes]
---

## Objectif utilisateur

La commission d'un agent n'est touchée que par son agence.

## Contexte

Réf : **P311.05** du fichier de pistes. La liste des commissions est au personnel ; les trois gestes ne regardaient que `payouts.approve` et le profil actif.

## Décision du porteur

> approuver, solder ou annuler une commission exige d'être du personnel de l'agence de la ligne, en plus de la capacité ; tests : bailleur tenant `payouts.approve` → 403 sur les trois gestes ; personnel → inchangé ; spec : ADR-0049 § 3, amendée par la session

## Delta à produire

- [x] `CommissionEntryPolicy` : `markPaid`, `cancel` et `settle` exigent `staffAgencyId()` égal à l'agence de la ligne.
- [x] `CapabilityEffects` : `payouts.approve` sans effet pour un bailleur, il ne lui restait que ces gestes.

## Critères d'acceptation

- [x] Un bailleur qui tient `payouts.approve` reçoit 403 sur les trois gestes, et la ligne ne change pas.
- [x] Un agent qui la tient solde toujours les lignes d'un collègue.

## Hors périmètre

- L'amendement d'ADR-0049 § 3 : par la session.

## Notes d'implémentation

- Avant correctif : solder rendait 200 au bailleur. Ablation, retour au profil actif : 2 rouges.
