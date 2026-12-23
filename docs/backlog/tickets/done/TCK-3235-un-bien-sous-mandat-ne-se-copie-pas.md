---
id: TCK-3235
title: "Un bien publié sous mandat ne se copie pas"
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
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0079-la-publication-sous-mandat-takussan.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [radar, mandat, back, pistes]
---

## Objectif utilisateur

L'annonceur qui dit STOP, ou qui reprend ses biens, ne laisse aucune copie de son annonce en ligne derrière lui.

## Contexte

Réf : **P265.06** du fichier de pistes. Règle : ADR-0079, amendement du 2026-12-23, § 2.

**Décision du porteur** : « copier un bien publié sous mandat est refusé (422 `property.mandate_not_duplicable`), et l'écran n'offre plus le geste ; message, en `fr` : « Ce bien est publié sous mandat : il ne peut pas être copié. », en `en` : « This property is published under mandate: it cannot be duplicated. », et le texte français en `wo` ; une fois repris par son annonceur, le bien se copie librement dans son compte ; tests : sous mandat → 422 et aucun bien créé, repris → copie permise ; spec : ADR-0079, amendée par la session »

## Contrat de données

- `POST /api/properties/{property}/duplicate` : 422 `property.mandate_not_duplicable`.
- `abilities.duplicate` à faux : c'est elle que lisent les menus du bien (`gestesDuBien()`, ADR-0139).

## Contraintes strictes (métier)

- Le refus vient avant toute écriture ; les droits se jugent avant lui (403 inchangé).

## Delta à produire

- [x] Refus dans `PropertyDuplicationService`.
- [x] Aptitude `duplicate`, fiche et liste.
- [x] Message dans les trois langues.

## Critères d'acceptation

- [x] AC1 — Sous mandat : 422, aucun bien créé.
- [x] AC2 — L'aptitude est fausse sur la fiche et dans la liste.
- [x] AC3 — Repris par son annonceur : la copie est permise, et l'aptitude vraie.

## Hors périmètre

- Les copies faites avant ce ticket : le drapeau `radar_mandate` est éteint, il n'y en a pas à traiter.

## Notes d'implémentation

- Aucun code front : les deux menus du bien n'offrent « Dupliquer » que si `abilities.duplicate` est vraie, et le message du
  refus vient de l'API.
- Ablation : le refus du service retiré, la route rend 201 et le test rougit. Avant le correctif, l'aptitude était vraie.
