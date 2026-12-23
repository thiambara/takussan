---
id: TCK-3253
title: "Bien ou fiche client supprimés : l'agence répond encore à l'avis, lit ses documents internes et reste joignable dans le groupe"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3251]
blocks: []
spec_refs:
  features:
    - "docs/features.md#111-avis--réputation"
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#11-review"
    - "docs/models-spec.md#18-conversation-"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-267--écritures-jugées-sur-un-parent-mis-en-corbeille"
tags: [back, avis, messagerie, documents, autorisation, pistes]
---

## Objectif utilisateur

L'agence garde, sur un bien ou une fiche client qu'elle a supprimés, les gestes qu'elle avait.

## Contexte

Réf : **P267.07** du fichier de pistes.

## Décision du porteur

> les trois points : la réponse à l'avis (écrire, retirer) se juge sur `reviews.agency_id` quand le bien est supprimé ; un document interne d'une fiche client supprimée garde ses lecteurs d'avant, avec P267.02, l'agent parti refusé ; le groupe de messagerie lit l'agence du bien corbeille comprise ; tests : chaque point, supprimé et en place, et un compte d'une autre agence refusé ; spec : ADR-0138, amendée par la session

## Delta à produire

- [x] `ReviewPolicy::reply()` : bien supprimé, le personnel de `reviews.agency_id`.
- [x] `MessagingReach::contextAgencyId()` : le bien du groupe, ou celui de son bail, corbeille comprise.
- [x] Document interne : livré par `Document::porteur()` (TCK-3251).
- [x] Tests : `ReviewModerationScopeTest`, `ParticipantManagementTest`, `GestesSurUnPorteurEnCorbeilleTest`.

## Critères d'acceptation

- [x] AC1 — Avis d'un bien supprimé : admin et agent répondent et retirent leur réponse ; agent parti, bailleur membre et
  autre agence, 403.
- [x] AC2 — Document interne d'une fiche supprimée : lu par le personnel, refusé à l'agent parti, au client et à une autre
  agence.
- [x] AC3 — Groupe sur un bien supprimé, ou sur son bail : l'agent en place s'ajoute ; l'agent parti et une autre agence, 422.

## Hors périmètre

- Le bailleur du bien supprimé ne répond pas à l'avis : la décision le juge sur `reviews.agency_id`, donc sur l'agence.

## Notes d'implémentation

- Ablations : règle de l'avis absente, bien du groupe puis bien du bail lus sans corbeille, tous rouges.
