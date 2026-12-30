---
id: TCK-3676
title: "Un quartier ou un équipement refusé par erreur s'approuve, et le refus se confirme"
status: done
phase: P2
family: applicatif
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  adr:
    - "docs/adr/0062-referentiel-geographique-region-ville-quartier.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-314--décisions-du-personnel-que-rien-ne-permet-de-reprendre"
tags: [back, front, referentiels, geographie, console, pistes]
---

## Objectif utilisateur

Le super-admin reprend un refus fait par erreur, et sait avant de refuser combien d'annonces il détache.

## Contexte

Réf : **P314.06** du fichier de pistes. « Refuser » partait au premier clic, l'approbation d'une ligne refusée rendait 409, et aucun écran ne montrait les refus : le nom retapé ne donnait plus jamais de quartier.

**Décision du porteur (déléguée)** : validé — un quartier ou un équipement refusé s'approuve depuis la console (`rejected` → `approved`), avec un refus 409 `geo.name_taken` si un quartier actif de la même ville porte déjà ce nom ; un filtre « Refusées » dans l'onglet Propositions, d'où part le geste ; une confirmation avant « Refuser » qui dit le nombre d'annonces détachées ; les anciennes adresses et les anciens biens ne sont pas rattachés, et la confirmation le dit ; ADR-0062 amendé le 2026-12-25 ; tests : refusé puis approuvé, le nom retapé rend ce quartier ; nom déjà pris → 409 ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- `POST /api/admin/geo/neighborhoods/{id}/approve` et `POST /api/admin/tags/{id}/approve` acceptent une ligne refusée.
- `GET /api/admin/referentials/proposals?filter[status]=rejected` : les refus, le plus récent d'abord.

## Contraintes strictes (métier)

- Un quartier fusionné ne s'approuve pas. Deux refus du même nom ne deviennent pas deux quartiers approuvés.
- `meta.counts` reste le compte des propositions en attente, quel que soit le filtre : c'est celui de la pastille.

## Delta à produire

- [x] `GeoNeighborhoodModeration::approuver()` et `TagModeration::approuver()` : depuis `rejected` aussi ; le journal dit l'état d'avant.
- [x] `filter[status]` (`pending`, `rejected`) sur la file des propositions.
- [x] Filtre « Refusées », d'où part « Approuver » ; confirmation avant « Refuser » ; message propre au nom déjà pris.

## Critères d'acceptation

- [x] AC1 — Refusé puis approuvé, le nom retapé rend ce quartier ; l'adresse détachée reste détachée, avec son texte.
- [x] AC2 — Nom porté par un quartier actif de la ville → 409 `geo.name_taken`, et le quartier reste refusé.
- [x] AC3 — Un équipement refusé s'approuve ; un quartier ou un équipement déjà approuvé rend toujours 409.
- [x] AC4 — « Refusées » liste les refus, avec « Approuver » pour seul geste.
- [x] AC5 — « Refuser » demande confirmation et dit le nombre d'annonces détachées ; « Annuler » n'envoie rien.

## Hors périmètre

- Rattacher les anciennes adresses et les anciens biens (il faudrait garder leur lien d'origine).
- Le focus du clavier après le départ d'une ligne (angle 306).

## Notes d'implémentation

- L'approbation d'un quartier refusé verrouille sa ville : deux refus du même nom, approuvés à la fois, se verraient sinon l'un l'autre encore refusés.
- Un équipement n'a pas de contrôle de nom : `tags.name` est unique en base, le nom refusé n'a pu être repris.
- « Actif » a le sens du renommage : une proposition en attente du même nom bloque aussi.
- Ablations : le contrôle du nom retiré → `un quartier refuse dont le nom est pris reste refuse` rouge ; la clause des fusionnés retirée → `un quartier refuse puis fusionne ne s approuve pas` rouge. Les cinq tests de l'écran étaient rouges avant le code.
