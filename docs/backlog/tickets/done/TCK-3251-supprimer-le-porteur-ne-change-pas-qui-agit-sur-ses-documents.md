---
id: TCK-3251
title: "Supprimer un bien, un bail, une réservation ou une fiche client ne change pas qui agit sur ses documents"
status: done
phase: P1
family: back
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: [TCK-3253]
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#22-document-"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-267--écritures-jugées-sur-un-parent-mis-en-corbeille"
tags: [back, documents, autorisation, rgpd, pistes]
---

## Objectif utilisateur

L'agence garde les documents d'un bien ou d'une fiche client qu'elle supprime ; l'agent qui l'a quittée ne les retrouve pas.

## Contexte

Réf : **P267.02** du fichier de pistes. Le porteur en corbeille se lisait nul, donc « sans agence » : le téléverseur parti
retrouvait la lecture, le dépôt de version et la suppression, et l'agence perdait la lecture.

## Décision du porteur

> supprimer le porteur d'un document (bien, bail, réservation, fiche client) ne change pas qui agit dessus : le porteur se lit corbeille comprise en un seul endroit, d'où la policy et la forme SQL tirent l'agence ; l'agent parti est refusé pour lire, déposer une version, partager et supprimer ; l'agence et le bailleur gardent les droits qu'ils avaient ; un porteur réellement absent vaut refus ; tests : chaque geste × porteur supprimé × agent parti, admin, téléverseur en place, bailleur, et parité liste et fiche ; spec : ADR-0138, amendée par la session

## Contraintes strictes (métier)

- La règle précise de P260.04 (TCK-3202) reste : personne ne crée de lien public vers un document au porteur supprimé.
- Un document interne d'une fiche client suit la même lecture du porteur (P267.07, TCK-3253).

## Delta à produire

- [x] `Document::porteur()` : le porteur, corbeille comprise, lu par `DocumentPolicy`, l'index de recherche, les noms
  d'auteurs, la visibilité et le rappel d'expiration.
- [x] `DocumentPolicy` : les deux formes SQL lisent la corbeille ; un porteur qui n'existe plus vaut refus.
- [x] `DocumentController` : la cible d'une liste se lit corbeille comprise.
- [x] `DocumentSearchService::filtreDeLecture()` : `carrier_present = true`.
- [x] Tests : `GestesSurUnPorteurEnCorbeilleTest`.

## Critères d'acceptation

- [x] AC1 — Bien, bail, réservation et fiche client : lire, déposer une version, supprimer, lister les liens et figurer
  dans la liste rendent le même verdict en place et en corbeille, pour l'agent parti, l'admin, le téléverseur en place, le
  bailleur et une autre agence.
- [x] AC2 — Porteur réellement absent : refus partout, liste comprise, téléverseur compris.
- [x] AC3 — La recherche Meilisearch rend ce que la règle SQL rend.

## Hors périmètre

- L'arbre du coffre de l'agence ne montre toujours que les biens et baux en place.
- Les notices affichées (`context`, `lease`) d'un document au porteur supprimé restent vides.

## Notes d'implémentation

- **Contredit TCK-2764**, qui écrivait « voulu » que les documents d'un brouillon de bail abandonné ne se lisent plus que
  par leur téléverseur : la décision nomme le bail, l'agence les lit donc. L'attendu de `LeaseDraftAbandonTest` a suivi.
- **Le titulaire d'un bien supprimé liste et révoque ses liens** : TCK-3202 le laissait hors périmètre ; la décision
  lui rend les droits qu'il avait.
- `porteur()` lit tout type de porteur corbeille comprise, pas les quatre seuls : un état des lieux ou un profil supprimé
  suit la même règle.
- `Document::PORTEURS` énumère les porteurs pour la forme SQL ; un test relève les modèles et rougit s'il en manque un.
- L'index change de contenu : `docker/release.sh` réimporte seul, l'empreinte `.search-shape` couvre `Document`.
- Sept ablations, sept rouges : porteur lu sans corbeille, porteur absent (policy, puis SQL), corbeille de la règle
  d'auteur en SQL, bien d'une réservation, cible de la liste, bascule de visibilité.
