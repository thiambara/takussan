---
id: TCK-3766
title: "Un locataire déjà dans les lieux n'est ni accueilli ni relancé pour une entrée"
status: done
phase: P1
family: full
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-324--bail-enregistré-ou-signé-après-son-début-vu-par-ce-qui-lit-ses-loyers-échus"
tags: [back, front, bail, onboarding, notifications, pistes]
---


## Objectif utilisateur

Le locataire en place depuis des mois n'est pas accueilli comme s'il entrait, et son agence n'attend pas un état des lieux d'entrée.

## Contexte

Réf : **P324.09** du fichier de pistes. Règle : ADR-0152 § 7. Seul un renouvellement était exempté de la liste d'entrée (TCK-2368).

## Décision du porteur

> après P324.01 : un bail déclaré repris n'ouvre ni liste d'entrée, ni rappel, ni motif `onboarding_incomplete`, ni fenêtre de bienvenue ; sans déclaration, un bail commencé plus de trente jours avant sa signature est traité de même ; l'avis et l'e-mail disent que le bail est actif, sans « Bienvenue chez vous » ; les listes déjà créées restent ; tests : bail de six mois → avis sans bienvenue, aucune liste ; bail signé trois jours après l'entrée → inchangé ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0152, écrite par la session

## Contrat de données

`GET /api/leases` et la fiche rendent `tenant_already_housed` (booléen) quand `start_date`, `signed_at` et `rent_settled_until` sont lus ; `rent_settled_until` entre dans les champs demandables du bail. Sans ces trois colonnes, la clé est absente.

## Contraintes strictes (métier)

- Une seule règle, `RepriseDuBail::dejaDansLesLieux()`, lue par la liste d'entrée, l'avis, l'e-mail et la fenêtre de bienvenue.
- Les listes déjà créées restent.

## Delta à produire

- [x] `TenantOnboardingService::create()` : pas de liste, donc ni rappel ni motif `onboarding_incomplete`.
- [x] `TenantWelcomeNotification` : « Votre bail … est actif ».
- [x] `useTenantWelcomeOnce` : pas de fenêtre.

## Critères d'acceptation

- [x] AC1 — Bail de six mois : avis sans bienvenue, aucune liste.
- [x] AC2 — Bail signé trois jours après l'entrée, ou avant elle : inchangé.
- [x] AC3 — Un bail repris n'ouvre pas la fenêtre ; un bail neuf du même compte l'ouvre.

## Hors périmètre

- La fenêtre de bienvenue d'un bail renouvelé : inchangée.

## Notes d'implémentation

- Hypothèse : « déclaré repris » veut dire qu'un mois ANTÉRIEUR à celui de la signature est déclaré réglé. Déclarer réglé le seul mois en cours, c'est le premier loyer payé à l'entrée ; répondre « aucun mois réglé » laisse la règle des trente jours décider.
- Ablations : la condition retirée de la liste → 4 rouges ; du titre → 4 rouges ; du filtre de la fenêtre → 1 rouge.
