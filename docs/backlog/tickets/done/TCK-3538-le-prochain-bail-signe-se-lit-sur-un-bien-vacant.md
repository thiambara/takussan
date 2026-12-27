---
id: TCK-3538
title: "Un bien vacant dont le prochain bail est signé se lit « Loué à partir du … »"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2637, TCK-2638, TCK-2639]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-300--un-bien-loué-par-un-bail-en-vigueur-reste--disponible--et-en-ligne"
tags: [api, front, lease, properties, pistes]
---

## Objectif utilisateur

Un bien déjà reloué ne se présente plus comme une vacance à combler.

## Contexte

Réf : **P300.06** du fichier de pistes. L'occupation ne retient qu'un bail commencé : un bien dont le bail suivant est signé se lisait « Vacant depuis N j », entrait dans les vacances de plus de 60 jours, et l'écran proposait de le publier. Critère accordé : V7.

## Décision du porteur

> les trois états d'occupation et le taux du jour ne changent pas ; le bloc `occupancy` rend en plus le prochain bail `active` à venir (début, et locataire sous la même confidentialité que le bail en cours), affiché « Loué à partir du … » à la place de « Vacant depuis … » ; le bien reste sous le filtre « Vacant », sort des vacances de plus de 60 jours, et « Publier l'annonce » n'est plus proposé ; « Créer un bail » reste accessible sans être mis en avant, un bail court avant le suivant étant permis (ADR-0148) ; tests : bail signé pour dans six semaines → date rendue, absent de `vacant_over_60_days`, taux du jour inchangé ; au jour du début → `occupied` ; lecteur sans droit sur le locataire → la date sans le nom

## Hypothèses (mode sans humain)

- Le prochain bail est le plus proche des baux `active`, hors vente, dont le début est après aujourd'hui ; un bail à signer n'en est pas un.
- `next_lease` est rendu aussi sur un bien occupé (un second bail à venir) ; l'écran ne l'affiche que sur un bien vacant.
- La date va à tout lecteur du bloc ; l'`id` et le locataire, au seul lecteur de ce bail.
- Dans la barre du téléphone, le personnel garde ses deux gestes, tous deux en contour.
- Le wolof porte le texte français (langue en pause).

## Delta attendu

- [x] API : `occupancy.next_lease` (`start_date`, et `id` + `tenant` selon le droit), une requête par page.
- [x] API : `Property::scopeVacantForAtLeast()` écarte un bien dont le prochain bail est signé.
- [x] Front : « Loué à partir du … » dans la liste, la carte « Occupation » et l'onglet Location ; « Publier l'annonce » retiré ; « Créer un bail » en contour.

## Critères d'acceptation

- [x] Bail signé pour dans six semaines → date rendue, absent de `vacant_over_60_days`, taux du jour inchangé, toujours sous le filtre « Vacant ».
- [x] Au jour du début → `occupied`.
- [x] Lecteur sans droit sur le locataire → la date sans le nom.

## Hors périmètre

- Les trois états d'occupation et le taux du jour ne changent pas.

## Notes d'implémentation

- Ablation : la condition retirée de `scopeVacantForAtLeast()`, le droit de lecture forcé à vrai, `publicationProposee()` ou l'onglet sans la condition → rouge chaque fois ; remis, vert.
- `PropertyOccupancyQueryCountTest` porte désormais un bail à venir : le coût reste constant de 10 à 50 biens.
