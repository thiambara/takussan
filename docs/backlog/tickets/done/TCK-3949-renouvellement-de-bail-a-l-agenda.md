---
id: TCK-3949
title: "L'agenda montre le renouvellement d'un bail à partir du bail renouvelé"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [back, agenda, baux, pistes]
---

## Objectif utilisateur

L'agence et le bailleur voient à l'agenda le jour où un bail renouvelé commence.

## Contexte

Réf : **P341.06** du fichier de pistes. L'évènement « Renouvellement » se lisait sur `leases.renewal_date`, qu'aucune route n'écrit : personne ne le voyait.

## Décision du porteur (déléguée)

l'évènement « Renouvellement » de l'agenda naît du bail de renouvellement : pour un bail dont `renewed_from_lease_id` est posé, il tombe à son `start_date` et mène à ce bail ; `CalendarEventCollector` ne lit plus `renewal_date` ; les statuts retenus, l'exclusion des ventes, le périmètre de lecture, l'évènement « Fin de bail » et la forme de la réponse (`kind: renewal`) ne changent pas ; aucun texte neuf, aucune migration ; tests : un bail renouvelé par `POST /api/leases/{id}/renew` → l'évènement au premier jour du nouveau bail, né `active` comme `pending_signature` ; un bail sans parent → aucun évènement de renouvellement ; `CalendarNewTypesTest` ne pose plus `renewal_date` par fabrique ; reste : le sort de la colonne `leases.renewal_date`, que plus rien ne lirait hors de la ressource du bail

## Reste à faire

le sort de la colonne `leases.renewal_date`, que plus rien ne lirait hors de la ressource du bail

## Contraintes strictes

- Statuts retenus, exclusion des ventes, périmètre de lecture, « Fin de bail » et forme de la réponse inchangés.
- Ni texte neuf, ni migration.

## Delta à produire

- [x] `CalendarEventCollector::leaseEvents()` lit `renewed_from_lease_id` et `start_date`.
- [x] `CalendarNewTypesTest` : renouvellement par la route, `active` et `pending_signature` ; plus de date posée par fabrique.

## Critères d'acceptation

- [x] AC1 — un bail renouvelé par `POST /api/leases/{id}/renew` donne l'évènement au premier jour du nouveau bail, et y mène.
- [x] AC2 — un bail sans parent n'en donne aucun.

## Notes d'implémentation

- Deux cas rouges avant le correctif (aucun évènement `renewal`).
