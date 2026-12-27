---
id: TCK-4093
title: "Un calcul ne relit plus un journal que l'on purge"
status: done
phase: P1
family: full
estimate: L
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md"
  adr:
    - "docs/adr/0175-un-calcul-ne-relit-pas-le-journal-d-activite.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-393--des-calculs-relisent-le-journal-dactivité-purgé"
tags: [api, baux, migration, journal, pistes]
---

## Objectif utilisateur

Un loyer, une pénalité ou une date ne change pas parce que le journal a été nettoyé.

## Contexte

Réf : **P393.01**, **P393.02**, **P393.03**, **P393.04**, **P393.05** du fichier de pistes. Le journal d'activité se purge ; cinq calculs y relisaient un fait dont ils ont besoin plus longtemps.

## Décision du porteur (déléguée)

> Un fait à garder a sa propre place, plutôt qu'une purge qui épargne certaines entrées.
>
> Une étape n'est plus proposée sur un fait de plus de 12 mois, plutôt que de garder tous les écarts.

## Contraintes strictes (métier)

- ADR-0175 : un fait relu au-delà de la durée de garde a sa colonne ou sa table ; lire le journal reste permis quand la fenêtre y tient.
- Le journal continue de tracer qui a fait quoi.

## Delta à produire

- [x] Migration `2026_12_27_393010` : tables `lease_rent_reviews` et `agency_suspensions`, colonnes `leases.unbilled_months` et `owner_profiles.departed_at`, reprises de ce que le journal porte encore ; `down()` écrit.
- [x] Lectures et écritures basculées ; `CustomerSuggestedStageQuery` borne ses faits à la durée de garde.

## Critères d'acceptation

- [x] AC1 — Journal vidé → un mois ancien se facture à son loyer d'alors, l'historique des révisions reste.
- [x] AC2 — Journal vidé → mois sans loyer conservés, un seul avis.
- [x] AC3 — Journal vidé → pénalité toujours rendue pour le temps de suspension.
- [x] AC4 — La migration reprend le journal, se défait et se rejoue.

## Hors périmètre

- Les révisions déjà purgées avant la migration ne se retrouvent pas.
