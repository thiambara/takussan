---
id: TCK-3647
title: "Les alertes et les indicateurs de l'agence ne s'écrivent que par son personnel"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models:
    - "docs/models-spec.md#64-kpiconfig-"
    - "docs/models-spec.md#65-thresholdalert-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-311--rôle-personnalisé-de-bailleur-ou-de-prestataire-qui-porte-des-capacités-du-personnel"
tags: [api, roles, permissions, indicateurs, pistes]
---

## Objectif utilisateur

L'équipe de l'agence garde ses alertes et ses indicateurs : personne ne les supprime sans pouvoir les voir.

## Contexte

Réf : **P311.07** du fichier de pistes (A1). Un bailleur dont le rôle personnalisé porte `agency.update` créait, modifiait et supprimait alertes et indicateurs, quand les deux listes lui rendaient 403. ADR-0031 § 1 : le périmètre de l'agence est celui de son personnel.

## Delta à produire

- [x] `AgencyIndicatorPolicy` : l'écriture demande le personnel de l'agence, comme la lecture, en plus de la capacité.
- [x] `agency.update` sans effet pour un bailleur dans `CapabilityEffects`.

## Critères d'acceptation

- [x] Un bailleur qui tient la capacité est refusé sur les six gestes et sur les deux listes ; rien n'est écrit.
- [x] Un agent qui la tient, l'admin et l'administrateur principal gardent leurs gestes.

## Hors périmètre

`PATCH /api/agencies/{a}` reste à un administrateur (`AgencyPolicy::configure`), pour l'agent comme pour le bailleur.

## Notes d'implémentation

- Ablation : la condition remise sur le profil actif, 2 rouges (les six gestes, et le catalogue des effets).
