---
id: TCK-3898
title: "Les préférences de recherche du profil demandent « Louer », « Acheter » ou « Les deux »"
status: done
phase: P1
family: front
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-332--deux-écrans-qui-créent-le-même-objet-dont-lun-envoie-un-corps-plus-court"
tags: [front, profile, search, pistes]
---

## Objectif utilisateur

Une alerte créée depuis le profil dit quel contrat on cherche.

## Contexte

Réf : **P332.08** du fichier de pistes. Le formulaire ne composait que type, villes et budget : une alerte « 50 000 000 au plus » ne rendait que des loyers.

## Décision du porteur

> les préférences de recherche du profil demandent « Louer », « Acheter » ou « Les deux », sur « Les deux » tant que rien n'est choisi ; le choix s'écrit en `contract_type` (`rent` ou `sale`), et la clé est absente pour « Les deux » ; une alerte existante montre et garde le sien ; tests : alerte neuve « Acheter » → `contract_type: sale` ; « Les deux » → clé absente ; alerte existante en location modifiée sur le budget → toujours en location ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] Un choix à trois réponses, écrit en `contract_type` (`rent`, `sale`), clé absente pour « Les deux ».

## Critères d'acceptation

- [x] AC1 — Alerte neuve : « Acheter » → `sale`, « Louer » → `rent`, « Les deux » (le défaut) → clé absente.
- [x] AC2 — Une alerte en location modifiée sur le budget reste en location.
- [x] AC3 — « Les deux » sur une alerte existante retire `contract_type` et lui seul.

## Hors périmètre

- L'API, qui acceptait déjà la clé.
- Le report dans `docs/features.md` : `/sync-specs`.

## Notes d'implémentation

- Élargit le formulaire borné par TCK-136 (type, budget, villes), par décision du porteur.
- Les clés `wo` portent le texte français, comme convenu (D-24).
