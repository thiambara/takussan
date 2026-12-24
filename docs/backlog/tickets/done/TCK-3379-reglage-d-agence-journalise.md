---
id: TCK-3379
title: "Un réglage d'agence écrit par la route brute laisse une trace au journal de l'agence"
status: done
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

- [x] API : écriture des lignes d'agence avec leur trace ; famille « settings ».
- [x] Front : libellé `admin.audit.events.agency_setting_updated`, que les deux journaux lisent ; l'avant → après du panneau de la console nomme le réglage.

## Critères d'acceptation

- [x] AC1 — Créer, modifier, supprimer par HTTP : trois activités lues par l'administrateur de l'agence, aucune par celui d'une autre.
- [x] AC2 — Une valeur identique n'ajoute aucune activité.
- [x] AC3 — Si l'activité ne s'écrit pas, le réglage ne change pas.
- [x] AC4 — « Réglage de l'agence modifié » se lit dans le journal de l'agence et dans celui de la console.

## Hors périmètre

- Les changements antérieurs à la livraison.
- Montrer l'avant → après dans le journal de l'agence, dont le tableau ne montre aucune valeur aujourd'hui.

## Notes d'implémentation

- L'ancienne valeur se lit sous le verrou de la **ligne** de réglage, pas sous celui de l'agence : chaque ligne du journal prend un `KEY SHARE` sur l'agence, et un `for update` sur elle ouvrirait un cycle avec tout écrivain qui journalise.
- « Identique » se juge au type du catalogue (`5` et `"5.00"`, `true` et `1`), mais `null` (« aucun plafond ») et `0` restent deux réglages contraires. Hypothèse : une valeur identique n'ajoute rien **au journal** ; la ligne se réécrit comme avant (`updated_by_id`, forme canonique), puisque aucune règle d'écriture ne change.
- Créer une ligne « aucun plafond » se journalise (`null` → `null`) : elle remplace le plafond de la plateforme.
- Une ligne posée par la console sans agence, ou pour une agence inexistante, n'a pas de journal où s'écrire : elle passe sans trace, comme avant.
- Un seul libellé, sous `admin.audit.events` : la console le lit avant les siens (`useLibelleDEvenement`).
- Ablations, une par une : comparaison retirée → 5 rouges ; `null == 0` → 1 ; transaction de la modification retirée → 1 ; relecture sous verrou retirée → 1 ; famille retirée → 1 ; nom du réglage dans la console retiré → 1.
