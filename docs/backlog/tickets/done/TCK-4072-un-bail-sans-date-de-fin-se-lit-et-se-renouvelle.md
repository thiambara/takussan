---
id: TCK-4072
title: "Un bail sans date de fin se lit et se renouvelle comme tel"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-372--un-bail-sans-date-de-fin-mal-lu"
tags: [api, front, baux, migration, pistes]
---

## Objectif utilisateur

Un bail sans date de fin ne produit ni phrase coupée, ni fin inventée, ni bien occupé pour toujours.

## Contexte

Réf : **P372.01**, **P372.02**, **P372.03**, **P372.04** du fichier de pistes. La date de fin est facultative, mais plusieurs lectures la supposaient présente.

## Décision du porteur (déléguée)

> Une location saisonnière garde une fin proposée, puisqu'elle est obligatoire.
>
> Les baux déjà renouvelés sont corrigés par migration plutôt qu'à la lecture.

## Contraintes strictes (métier)

- Un renouvellement garde la nature du bail tant que la personne n'en décide pas autrement.
- La fin effective a une seule définition : `BauxEnCours::finEffective()`.

## Delta à produire

- [x] `notifications.lease_renewed.period_open`.
- [x] `LeaseRenewalService::handOver()` : un parent sans fin s'arrête la veille du nouveau bail.
- [x] Migration `2026_12_27_372010` pour les baux déjà renouvelés, avec une marque qui permet de la défaire.
- [x] `occupancy.lease.effective_end_date`, lu par la carte et la fiche du bien.
- [x] Dialogue de renouvellement : pas de fin proposée pour un bail sans fin.

## Critères d'acceptation

- [x] AC1 — Renouvellement sans fin → e-mail complet, sans « au . ».
- [x] AC2 — Bail sans fin renouvelé → fin posée la veille du nouveau.
- [x] AC3 — Dialogue ouvert sur un bail sans fin → champ vide, aucune fin envoyée.
- [x] AC4 — Bien en préavis → la date du congé, avec ou sans terme au bail.

## Hors périmètre

- Échéancier et indemnité de départ (déjà traités par TCK-3863).
