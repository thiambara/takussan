---
id: TCK-3267
title: "Des moyens de versement non lus ne sont plus une liste vide, et l'ajout ne remplace plus le défaut"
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
tags: [front, versements, erreurs, pistes]
---

## Objectif utilisateur

Ajouter un moyen de versement sans perdre, sans le savoir, son moyen par défaut.

## Contexte

Réf : **P269.02** du fichier de pistes. Liste en 500 : « Aucune destination enregistrée », formulaire ouvert, et l'ajout envoyait `is_default: true`.

## Delta à produire

- [x] Liste non lue : l'erreur et « Réessayer », ni texte vide, ni ajout.
- [x] L'ajout n'envoie plus `is_default` : l'API le donne à la première destination, et à elle seule.

## Critères d'acceptation

- [x] AC1 — Liste en 500 ou en cours : aucun « Aucune destination », aucun formulaire.
- [x] AC2 — Le corps du `POST` ne porte jamais `is_default`.

## Hors périmètre

- L'API (`PayoutMethodService::create()`), inchangée.

## Notes d'implémentation

- L'ajout était aussi ouvert pendant le chargement, avec le même `is_default: true`. Ablation : 4 rouges.
