---
id: TCK-3144
title: "L'agent suspendu ou retiré ne partage plus les documents du bien qu'il a saisi"
status: done
phase: P1
family: back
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
    - "docs/models-spec.md#29-documentsharelink-"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [back, documents, autorisation, pistes, adr-0031]
---

## Objectif utilisateur

L'agence qui suspend ou retire un agent n'a plus à craindre qu'il publie, lise ou révoque les liens publics de ses
documents.

## Contexte

Réf : **P260.01** du fichier de pistes.

`DocumentPolicy::share` lisait `properties.user_id` par l'identité, alors que cette colonne désigne aussi bien l'agent
qui a saisi le bien (ADR-0031, `BailleurDuBien`). `view` lui refusait la fiche ; `share` lui ouvrait les liens.

## Contraintes strictes (métier)

- Aucun appelant légitime ne perd le geste : personnel actif, bailleur du bien, propriétaire d'un bien sans agence,
  sujet d'une fiche client, titulaire d'un profil.
- La règle reste dans la policy.

## Delta à produire

- [x] `DocumentPolicy::share` : sur un bien, la branche du titulaire passe par `bailleurEcrit`.
- [x] Tests : `AgentCreateurDocumentsDuBienTest`, agent suspendu et agent retiré, plus les témoins.

## Critères d'acceptation

- [x] AC1 — Agent suspendu, puis agent retiré : lister, créer et révoquer un lien rendent 403, et rien ne change en base.
- [x] AC2 — Le bailleur du bien, le propriétaire d'un bien sans agence et le sujet d'une fiche client gardent les trois
  gestes.

## Hors périmètre

- Révoquer les liens que l'agent avait créés avant son départ.
- Les liens d'un document dont le porteur est supprimé (P260.04, à valider).

## Notes d'implémentation

- La règle du bailleur ne vaut que pour un bien : appliquée à tout porteur, elle retire le partage au sujet d'une fiche
  client, qui n'a pas de profil propriétaire.
- Ablations : correctif retiré, les deux cas de l'agent rougissent (200 au lieu de 403) ; règle du bailleur étendue à
  tout porteur, le témoin de la fiche rougit.
