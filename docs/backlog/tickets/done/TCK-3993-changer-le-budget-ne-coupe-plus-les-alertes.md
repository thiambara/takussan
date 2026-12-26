---
id: TCK-3993
title: "Changer son budget de recherche ne coupe plus les alertes d'un compte sans adresse vérifiée"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#24-recherche--filtres"
  models:
    - "docs/models-spec.md#23-savedsearch-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-347--valeurs-quun-geste-envoie-doffice-sans-lire-celle-de-lobjet"
tags: [front, profil, recherche, alertes, pistes]
---

## Objectif utilisateur

Une personne corrige ses critères de recherche sans perdre l'alerte qu'elle avait.

## Contexte

Réf : **P347.01** du fichier de pistes. À chaque enregistrement, le formulaire envoyait `notification_frequency`, et toujours `off` quand l'adresse n'était pas vérifiée. TCK-136 n'exige l'adresse vérifiée que pour activer une alerte.

## Delta à produire

- À la modification d'une recherche existante, `notification_frequency` ne part que si l'interrupteur ou la fréquence a changé.
- Tests : `SearchPreferencesForm.test.tsx`.

## Critères d'acceptation

- [x] Budget seul changé, adresse vérifiée ou non → la clé est absente du corps.
- [x] Interrupteur coupé → `off` ; fréquence changée → la nouvelle.
- [x] La création d'une recherche et la garde d'activation ne changent pas.

## Hors périmètre

- La création, et l'exigence d'une adresse vérifiée côté API.

## Reste à faire

montrer allumée l'alerte active d'un compte sans adresse vérifiée et permettre de l'éteindre depuis ce formulaire, et décider si l'API exige l'adresse vérifiée

## Notes d'implémentation

- Les deux tests du budget rougissent sur le code d'avant : `off` sans adresse vérifiée, `daily` avec.
