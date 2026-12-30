---
id: TCK-3952
title: "L'accueil du bailleur qui est aussi du personnel ne montre que ses biens"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3950]
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models:
    - "docs/models-spec.md#21-maintenancerequest-"
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, front, accueil, bailleur, maintenance, visites, pistes]
---

## Objectif utilisateur

Un membre du personnel qui est aussi bailleur ne trouve, dans « À faire maintenant » du bailleur, que les devis et les visites de ses propres biens.

## Contexte

Réf : **P342.06** du fichier de pistes. TCK-2624 (AC5) l'écrit : « Un devis d'un bien d'un autre bailleur n'apparaît jamais ». Le bloc comptait sur la portée de lecture de l'API, qui ajoute toute l'agence pour le personnel.

## Contraintes strictes

- Aucun droit de lecture ne change : le filtre ne fait que restreindre, et reste facultatif.
- « Dont je suis le bailleur » se juge par `BailleurDuBien`, la règle des gestes.
- La file des visites de l'administrateur et la pastille du menu gardent leur portée, donc une autre clé de cache.

## Delta à produire

- API : `filter[as_landlord]=1` sur `GET /api/maintenance-requests` et `GET /api/property-visits` (`AsLandlordFilter`).
- Front : envoyé par les devis à valider, les interventions en cours et les visites à confirmer du bailleur (accueil, résumé, « Rapports », page « Interventions »).

## Critères d'acceptation

- [x] Agent et bailleur, administrateur et bailleur : un devis et une visite rendus sur deux ; sans le filtre, les deux.
- [x] Un agent qui a saisi un bien sans en être bailleur : rien sous le filtre.
- [x] Un bailleur locataire ou visiteur ailleurs : ces lignes sortent de son accueil de bailleur.
- [x] La pastille du menu n'envoie pas le filtre.

## Hors périmètre

- Les listes complètes où mènent « Tout voir » et « Voir les autres » : P342.09.

## Notes d'implémentation

- Ablation : sans le filtre envoyé, le test du front rougit (`[null]` au lieu de `['1']`) ; sans le filtre de l'API, 400 sur les quatre cas.
- Le bien se lit corbeille comprise : la portée de la liste juge seule ce cas (ADR-0138).
- Piège de test : `actingAsRole()` passe `agency_id` à la fabrique, ce qui donne aussi un profil propriétaire au compte. L'agent « pas bailleur » se monte donc à la main.
