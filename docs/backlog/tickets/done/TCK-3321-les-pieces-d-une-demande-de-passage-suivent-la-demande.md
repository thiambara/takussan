---
id: TCK-3321
title: "Les pièces d'une demande de passage en agence se lisent et se partagent par les seuls lecteurs de la demande"
status: done
phase: P1
family: documents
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
    - "docs/models-spec.md#49-agencyupgraderequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-273--écrire-sans-pouvoir-lire--gestes-plus-larges-que-view"
  adr:
    - "docs/adr/0099-le-coffre-de-documents-la-liste-suit-la-lecture.md"
tags: [api, documents, autorisation, pistes]
---

## Contexte

Réf **P273.04**. `DocumentPolicy::manageShareLinks` accordait le partage au personnel de tout porteur qui a une
`agency_id`, y compris la demande de passage en agence, que `reaches` ne connaissait pas : un agent publiait un lien
vers les statuts qu'il ne pouvait pas lire, et un second administrateur ne les lisait pas.

## Décision du porteur

> les pièces jointes à une demande de passage en agence se lisent et se partagent par les seuls lecteurs de la demande, les administrateurs de l'agence : `reaches` gagne la branche `AgencyUpgradeRequest`, et `share` comme la liste des liens exigent `view` ; les liens déjà créés par un membre qui n'a pas ce droit sont révoqués ; tests : agent → 403 sur la fiche, les liens et le partage, second administrateur → 200 et 201, balayage des porteurs : aucun `share` vrai quand `view` est faux ; spec : ADR-0099, amendée par la session

## Critères d'acceptation

- [x] Agent : 403 sur la fiche, la liste des liens, le partage et la révocation.
- [x] Second administrateur : fiche 200, liens 200, partage 201 ; il ne modifie pas la pièce.
- [x] Aucun porteur ne donne `share` ni la liste des liens à qui n'a pas `view`.
- [x] Les liens créés par qui n'est pas administrateur en place de l'agence sont révoqués ; les autres restent.
- [x] La liste SQL et le filtre du moteur de recherche suivent la même règle.

## Notes d'implémentation

- « Les seuls lecteurs de la demande » vaut aussi pour le déposant : redevenu agent, il ne lit plus la pièce qu'il a
  jointe (`televerseurGarde`), ni dans la liste, ni dans la recherche.
- `manageShareLinks` exige `view` avant toute autre branche. Cela vaut pour tous les porteurs, pièces d'identité de
  profil comprises.
- `2026_12_23_332100` révoque les liens existants. Un créateur dont le compte n'existe plus compte comme sans droit.
  Le `down()` est vide : rouvrir ces liens republierait la pièce.
- Le premier essai d'ablation du filtre du moteur restait vert : l'hydratation repasse par la règle SQL et masquait la
  faute. `assertParite` éprouve désormais aussi le filtre du moteur seul.
