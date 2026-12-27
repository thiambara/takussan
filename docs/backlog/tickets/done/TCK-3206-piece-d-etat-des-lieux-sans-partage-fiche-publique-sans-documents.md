---
id: TCK-3206
title: "Une pièce d'état des lieux ne se partage pas, et la fiche publique d'un bien perd sa section de documents"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#22-document-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [back, front, documents, pistes]
---

## Objectif utilisateur

Une pièce d'état des lieux ne sort pas par un lien, et la fiche publique d'un bien n'a plus une section que rien ne
remplit.

## Contexte

Réf : **P260.09** du fichier de pistes. TCK-3154 a livré le plafond de téléchargements ; restaient ces deux points.

- L'agence et le bailleur ne pouvaient déjà pas partager une pièce d'état des lieux. Celui qui l'avait déposée, si.
- La fiche publique lisait `metadata.public`, qu'aucun écran ni aucune route n'écrit.

## Décision du porteur

> le reste de TCK-3154 : le partage d'une pièce d'état des lieux reste fermé à tous, et l'écran n'offre pas ce geste ; la section des documents de la fiche publique et sa route, que rien n'alimente, sont retirées avec leurs textes ; test : la fiche publique ne rend aucun document

## Contraintes strictes (métier)

- « À tous » comprend celui qui a déposé la pièce.
- Un lien créé avant cette règle se révoque encore par son auteur.

## Delta à produire

- [x] `DocumentPolicy::share()` refuse la pièce d'un état des lieux ; l'écran suit `abilities.share`.
- [x] `PropertyResource` et `PublicPropertyController` : plus de clé `documents` ni de chargement.
- [x] Route `public.properties.documents.file` et `PublicPropertyDocumentController` supprimés.
- [x] Front : `PropertyDocuments`, son type et ses trois textes supprimés en fr, en et wo.
- [x] Tests : `DocumentAbilitiesTest`, `PropertyDetailTest`.

## Critères d'acceptation

- [x] AC1 — Admin, bailleur et déposant lisent la pièce, `abilities.share` est faux et la création d'un lien rend 403.
- [x] AC2 — Un lien antérieur se révoque encore.
- [x] AC3 — La fiche publique ne rend aucun document, même avec un document marqué `metadata.public`.

## Hors périmètre

- Les liens déjà créés vers des pièces d'état des lieux restent valides jusqu'à leur terme ou leur révocation.
- `docs/features.md` et `docs/models-spec.md` citent encore la page publique d'un bien parmi les lecteurs du fichier
  actif : à reprendre par `/sync-specs`.

## Notes d'implémentation

- Deux ablations, deux rouges : le refus sur l'état des lieux, et la clé `documents` remise sur la fiche.
- `MediaDiskPublicDocumentTest` est retourné : l'ancienne adresse d'un document rend 404 dans tous les cas, document
  marqué public compris. Deux de ses cas, qui n'ont plus d'objet, ont disparu (URL présignée, retrait de la
  publication), comme le cas « page publique » de `DocumentCurrentFileTest`, celui de `RacineDesUrlTest` et la route
  dans les balayages de routes publiques.
