---
id: TCK-3472
title: "Planifier une visite exige de lire la fiche client choisie"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-290--règles-daccès-écrites-hors-des-policies-face-à-la-fiche-du-même-objet"
tags: [back, visites, crm, autorisation, pistes, adr-0031]
---

## Objectif utilisateur

L'agent planifie une visite pour ses clients, sans obtenir les coordonnées d'un client que l'agence ne lui ouvre pas.

## Contexte

Réf : **P290.01** du fichier de pistes, `validé`. Critères accordés : V3 (coordonnées d'un client) et V2 (un geste admis jusqu'ici est refusé). ADR-0031, amendement du 2026-12-24, point 1, déjà écrit par la session.

## Décision du porteur

> planifier une visite exige `view` sur la fiche client choisie, sauf si c'est celle que la demande de contact citée porte déjà et que l'agent lit cette demande ; le refus a la forme de celui d'un identifiant inconnu ; aucune visite, aucun avis ; tests : fiche d'un collègue → refus, sa fiche → 201, fiche liée à sa demande → 201 ; spec : ADR-0031, écrite ou amendée par la session

## Contrat de données

- `POST /api/property-visits` : `customer_id` d'une fiche illisible → 422 sur `customer_id`, corps identique à celui d'un identifiant inconnu.

## Delta à produire

- [x] `ClientDeLAgence` juge `CustomerPolicy::view` quand on lui donne un lecteur, sauf pour la fiche déjà portée par la demande.
- [x] `StorePropertyVisitRequest` lui passe l'appelant et la fiche de la demande citée.
- [x] Tests : `VisiteDUneFicheIllisibleTest`.

## Critères d'acceptation

- [x] AC1 — Fiche d'un collègue, agent sans `crm.view_all` : 422, même corps que pour un identifiant inconnu, aucune visite, aucun avis.
- [x] AC2 — Sa propre fiche : 201.
- [x] AC3 — Fiche que porte déjà la demande citée : 201 ; une autre fiche illisible, citée avec cette demande : 422.

## Hors périmètre

- `POST /api/contact-leads/{lead}/convert`, qui jugeait déjà `view` et garde son 403.

## Notes d'implémentation

- Lire la demande est déjà exigé par `authorize()` (`PropertyContactLeadPolicy::convert`), avant la règle du champ.
- Une demande sans fiche, citée avec la fiche d'un collègue, rendait déjà un refus, mais en 403, depuis `ContactLeadService::attach`. La règle du champ répond désormais avant lui, en 422 : `VisitFromContactLeadTest` suit cette forme.
- Ablation : lecture de la fiche retirée, 2 rouges ; exception de la demande retirée, 1 rouge.
