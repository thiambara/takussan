---
id: TCK-3776
title: "L'acheteur n'est pas accueilli en locataire"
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
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, front, bail, vente, accueil, pistes]
---

## Objectif utilisateur

Une vente activée n'ouvre ni bienvenue, ni liste d'entrée, ni rappel d'état des lieux.

## Contexte

Réf : **P326.04** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). Les deux écouteurs de `LeaseActivated` et la fenêtre de bienvenue ne lisaient pas le type du contrat.

## Décision du porteur

> une vente activée n'envoie pas `tenant_welcome`, n'ouvre ni liste d'entrée ni fenêtre de bienvenue ; les listes déjà nées d'une vente sont écartées dans `scopePending()`, sans réécrire de données, et ne se montrent plus à l'acheteur ; aucun message de remplacement ; tests : vente activée → aucun avis de bienvenue, aucune liste, aucun rappel ; liste ancienne d'une vente → hors du rappel et du motif ; location inchangée ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `SendTenantWelcomeNotification` et `TenantOnboardingService::create()` écartent la vente.
- [x] `TenantOnboardingChecklist::scopePending()` écarte les listes déjà nées d'une vente : rappel, file de l'agence, filtre et motif `onboarding_incomplete` la lisent tous.
- [x] `/api/me/leases/{lease}/onboarding-checklist` : `null` à la lecture, 404 à la complétion, pour une vente.
- [x] `useActiveLeaseSummaries` demande les locations seules : ni fenêtre de bienvenue, ni liste à l'accueil pour une vente.

## Critères d'acceptation

- [x] Vente activée → aucun avis de bienvenue, aucune liste.
- [x] Liste ancienne d'une vente → hors du rappel, de la file et du motif, et invisible de l'acheteur.
- [x] La location reçoit tout comme avant.

## Hors périmètre

- Un message propre à l'acheteur : la décision n'en veut pas.
- Réécrire ou supprimer les listes déjà nées.

## Notes d'implémentation

- Aucune donnée réécrite : `tenant_welcomed_at` reste nul sur une vente, il dirait sinon qu'un avis est parti.
- Le filtre du front nomme les trois types de location, faute de filtre « différent de » côté API ; `Exclude<LeaseType, 'sale'>` retient une faute de frappe, pas un type neuf oublié.
- Ablations, une par une : l'avis, la liste, `scopePending()`, la lecture de l'acheteur, le filtre du front → 1 rouge chacune.
