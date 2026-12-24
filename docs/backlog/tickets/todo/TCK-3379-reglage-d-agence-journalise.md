---
id: TCK-3379
title: "Un réglage d'agence écrit par la route brute laisse une trace au journal de l'agence"
status: doing
phase: P1
family: applicatif
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#26-audit--traçabilité"
  models:
    - "docs/models-spec.md#30-setting-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-283--réglage-dargent-dune-agence-changé-alors-que-des-pièces-sont-ouvertes"
tags: [reglages, journal, back, front, pistes]
---

## Objectif utilisateur

L'administrateur d'une agence lit au journal qui a changé un réglage de l'agence, quand, et de quelle valeur à quelle valeur.

## Contexte

Réf : **P283.06** du fichier de pistes, `validé (délégué)`. Critère accordé : V7 (lignes et libellé neufs au journal).

## Décision du porteur (déléguée)

> journaliser les lignes de portée agence écrites par la route brute `/api/settings`, pour ce qui change à partir de la livraison : création, modification et suppression écrivent chacune une activité `agency_setting_updated`, sujet l'agence visée, journal `Agency`, auteur la personne qui agit, avec la clé, l'ancienne et la nouvelle valeur déballées (ancienne nulle à la création, nouvelle nulle à la suppression) ; l'écriture et son activité sont dans la même transaction, et une valeur identique n'écrit rien ; l'événement est rangé dans la famille « settings » d'`AuditFamilies` et porte un libellé, « Réglage de l'agence modifié », dans le journal de l'agence et dans celui de la console (`fr` et `en`, `wo` en français) ; aucune règle d'écriture, aucun droit et aucun calcul ne change ; garde : les trois gestes par HTTP → trois activités lues par l'administrateur de l'agence, aucune par celui d'une autre ; reste : `docs/models-spec.md` § 30 (« sans journal, `updated_by_id` pour seule trace »), à aligner en session après livraison

## Reste à faire

`docs/models-spec.md` § 30 (« sans journal, `updated_by_id` pour seule trace »), à aligner en session après livraison

## Contrat de données

- `POST /api/settings`, `PUT|PATCH|DELETE /api/settings/{id}` : contrats inchangés.
- Activité `agency_setting_updated`, propriétés `key`, `old_value`, `new_value` (la forme du réglage de plateforme).

## Contraintes strictes (métier)

- L'écriture et son activité tiennent ou tombent ensemble.
- L'ancienne valeur est celle que l'écriture remplace, deux écritures simultanées comprises.

## Delta à produire

- [ ] API : écriture des lignes d'agence avec leur trace ; famille « settings ».
- [ ] Front : libellé `admin.audit.events.agency_setting_updated`, que les deux journaux lisent ; l'avant → après du panneau de la console nomme le réglage.

## Critères d'acceptation

- [ ] AC1 — Créer, modifier, supprimer par HTTP : trois activités lues par l'administrateur de l'agence, aucune par celui d'une autre.
- [ ] AC2 — Une valeur identique n'ajoute aucune activité.
- [ ] AC3 — Si l'activité ne s'écrit pas, le réglage ne change pas.
- [ ] AC4 — « Réglage de l'agence modifié » se lit dans le journal de l'agence et dans celui de la console.

## Hors périmètre

- Les changements antérieurs à la livraison.
- Montrer l'avant → après dans le journal de l'agence, dont le tableau ne montre aucune valeur aujourd'hui.

## Notes d'implémentation

_(à remplir par implementing-specs)_
