---
id: TCK-3551
title: "Une recherche hors UTF-8 ne trouve rien, au lieu de rendre 500"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#24-recherche--filtres"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-301--texte-reçu-avec-un-octet-nul-un-caractère-invisible-ou-de-lutf-8-invalide"
tags: [api, search, bug, pistes]
---

## Objectif utilisateur

Une adresse abîmée rend une liste vide, et le journal des erreurs ne garde que de vraies pannes.

## Contexte

Réf : **P301.05** du fichier de pistes (A1). Le client Meilisearch ne sait pas encoder en JSON une saisie hors UTF-8 : douze lectures rendaient 500, dont `search/suggest`, publique. `BookingSearch` et `LeaseSearch` portent déjà la règle : une telle saisie ne trouve rien.

## Delta à produire

- [x] La règle dans le filtre `search` commun (`HasQueryBuilder`), avant le choix entre moteur et base.
- [x] La même dans les chemins qui n'y passent pas : messages, documents, coffre, contacts, suggestion publique.

## Critères d'acceptation

- [x] Les douze lectures relevées rendent 200, et rien : liste vide, `meta.total` à 0, comptes à 0.
- [x] La page vide garde `per_page` et `page` demandés.
- [x] La suggestion publique ne propose rien, pas même les recherches populaires.

## Hors périmètre

- Le 422 de la liste des conversations, qui reste tel quel.
- Les recherches des routes `admin/` qui écrivent leur propre `LIKE`, jamais balayées.

## Notes d'implémentation

- Le filtre commun couvre aussi le repli SQL des modèles hors moteur.
- `conversations/contacts` ne rougit que si l'appelant a au moins un contact : un périmètre vide rend la liste avant d'interroger le moteur. Le test crée donc un collègue.
- Ablation : chaque fichier corrigé, remis seul à son état d'avant, fait rougir les cas de son chemin.
