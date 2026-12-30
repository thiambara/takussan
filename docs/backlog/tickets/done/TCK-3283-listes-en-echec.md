---
id: TCK-3283
title: "Neuf listes disent leur lecture en échec au lieu de « Aucun… »"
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
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, erreurs, listes, pistes]
---

## Objectif utilisateur

Une liste non lue le dit et se relance ; elle ne se présente plus comme vide.

## Contexte

Réf : **P269.10** du fichier de pistes. Lectures en 500, sans alerte : reversements de la plateforme, abonnement d'une agence, relances et caution d'un impayé, engagements, fil d'une candidature, exports, reversements et versements d'un bailleur, documents d'un bail dans la messagerie.

## Delta à produire

- [x] `EchecDeLecture` à la place de chacun de ces états vides.
- [x] Abonnement non lu : aucun geste (« Changer de plan… ») n'est offert ; une agence sans abonnement (200, `data: null`) les garde.
- [x] Impayé : la ligne ouverte reste montrée, l'échec des autres échéances et de la caution se dit dessous.
- [x] Documents d'un bail : une seule des deux lectures en échec retire « Aucun document » et le total.

## Critères d'acceptation

- [x] AC1 — Un test paramétré rend les six listes autonomes en 500 ; les trois blocs internes se testent dans la suite de leur écran.
- [x] AC2 — « Réessayer » relance la lecture en échec.

## Hors périmètre

- L'API, inchangée.

## Notes d'implémentation

- Garde : `feedback/__tests__/EchecDeLecture.listes.test.tsx`, à compléter pour une liste neuve.
- Ablation : 12 rouges sur 12.
