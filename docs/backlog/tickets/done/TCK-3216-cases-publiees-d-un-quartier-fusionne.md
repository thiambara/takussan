---
id: TCK-3216
title: "Un chiffre publié de l'indice reste dans le CSV et l'historique après la fusion de son quartier"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#138-marketindexsnapshot-"
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-266--indice-des-prix-demandés"
tags: [back, indice, pistes, adr-0141]
---

## Objectif utilisateur

Retrouver à sa source un chiffre de l'indice qu'on a cité, même si le quartier a depuis été fusionné dans un autre.

## Contexte

Réf : **P266.01** du fichier de pistes.

Le seul prédicat de lecture publique écartait tout quartier fusionné, quel que soit le mois : une fusion masquait
l'historique et les lignes du CSV déjà publiés sous CC BY 4.0. Rien n'était effacé en base.

## Décision du porteur

> une case publiée d'un quartier approuvé, puis fusionné, reste servie dans le CSV et l'historique, sous l'ancien nom et l'ancien slug du quartier ; l'historique de la cible la rend en série à part, le lieu entrant dans la clé, jamais additionnée ; la page de l'indice, le bloc des pages de lieu et le brouillon de texte continuent de l'écarter ; un quartier en attente ou refusé ne sort toujours pas ; test : fusionner après publication → les lignes du mois restent dans le CSV (ADR-0141, amendement du 2026-12-23) ; `docs/models-spec.md` est mis à jour par la session après livraison, rien à y faire

## Contraintes strictes (métier)

- Une case non publiée, ou d'un quartier jamais approuvé, ne sort nulle part.
- Deux quartiers n'ont jamais une série commune.

## Delta à produire

- [x] `MarketIndexSnapshot::scopeConservee()`, à côté de `scopeServie()` qui reste celle des pages.
- [x] `PublicMarketIndexController` : CSV et historique sur `scopeConservee()`, historique de la cible avec les quartiers fusionnés, lieu dans la clé de série.
- [x] Tests dans `PublicMarketIndexTest`.

## Critères d'acceptation

- [x] AC1 — Fusionner après publication → le CSV est identique, octet pour octet.
- [x] AC2 — `history` de la cible, ou de l'ancien slug → la série de la cible, puis celle du quartier fusionné, sous son ancien nom.
- [x] AC3 — L'indice d'un lieu et l'indice entier ne montrent pas le quartier fusionné, et son mois seul n'en devient pas la période.
- [x] AC4 — Un quartier en attente, refusé, ou fusionné sans avoir été approuvé ne sort toujours pas.

## Hors périmètre

- `docs/models-spec.md` § 138, mis à jour par la session après livraison.

## Notes d'implémentation

- `meta.first_period` suit la portée du CSV : elle borne la couverture du JSON-LD, qui décrit ce fichier.
- Si la cible est encore en attente, elle n'a pas de page : `history` rend 404 par les deux chemins jusqu'à son approbation. Le CSV, lui, garde les lignes.
- L'ancien test « un quartier sans page ne sort pas » fusionnait un quartier approuvé : son cas porte désormais sur un quartier fusionné en attente.
- Quatre ablations rougissent : la clé de série sans le lieu, `scopeServie()` ouverte aux fusionnés, le statut approuvé retiré, l'historique sans les fusionnés.
