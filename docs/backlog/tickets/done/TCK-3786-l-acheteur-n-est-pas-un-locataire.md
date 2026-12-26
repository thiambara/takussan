---
id: TCK-3786
title: "L'acheteur d'un bien n'a plus le rôle ni les droits d'un locataire"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3778]
blocks: [TCK-3788]
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, bail, vente, locataire, role, pistes]
---

## Objectif utilisateur

Un acheteur lit son contrat et joint l'agence, sans rien recevoir de ce qui revient à qui habite un logement loué.

## Contexte

Réf : **P326.09** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). Le rôle dérivé `tenant` et ses quinze lecteurs jugeaient les seuls statuts du bail (`ACTIVE_TENANT_LEASE_STATUSES`) : une vente `active` faisait de l'acheteur un locataire.

## Décision du porteur

> l'acheteur garde la lecture de son contrat, ses documents et la messagerie avec l'agence ; il n'a plus le rôle `tenant`, ni la demande d'intervention, ni les annonces aux locataires, ni les cartes de loyer et de logement ; une seule portée « location en cours », statuts et type, remplace la liste de statuts chez tous les lecteurs ; tests : acheteur sans autre bail → pas de rôle `tenant`, intervention refusée, annonce non reçue, contrat et fil lus ; acheteur aussi locataire → droits du locataire ; locataire inchangé ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `Lease::scopeLocationsEnCours()` et `estUneLocationEnCours()` : statuts en cours ET type autre que `sale`, la seule définition de « locataire ». La constante `ACTIVE_TENANT_LEASE_STATUSES` est retirée.
- [x] Rôle `tenant`, demande d'intervention (ouverture, liste, suite donnée par le demandeur), critère « locataires » des annonces, suspension d'une agence, accueil, console (filtre, « qui est-ce », dossier), export d'audit, auteur d'une demande vu du prestataire : tous passent par la portée.
- [x] `GET /api/me/rent-summary` ne lit que les locations : sans autre bail, l'acheteur reçoit `lease: null` et `schedule_state: null`.

## Critères d'acceptation

- [x] Acheteur sans autre bail → pas de rôle `tenant`, intervention refusée (403), annonce non reçue, cartes vides ; contrat, liste des contrats, PDF et agent de la vente toujours accessibles.
- [x] Acheteur aussi locataire → droits du locataire, sur son logement seulement ; la vente ne prend pas la place du logement.
- [x] Locataire, préavis compris → inchangé.

## Hors périmètre

- Le front : ses cartes ne se rendent déjà pas sans bail, et le menu « client » garde contrats, paiements et messages.
- `MessagingReach` garde les statuts : l'acheteur joint l'agent de sa vente.

## Notes d'implémentation

- Suite de la portée unique : l'acheteur ne reçoit plus l'avis de suspension de l'agence par son contrat, et sa vente quitte la liste « baux en cours » du dossier de la console.
- `docs/adr` cite encore `ACTIVE_TENANT_LEASE_STATUSES` : chemin fermé à l'agent.
- Ablations, une par une : le type dans la portée, le type en mémoire, annonces, demande, ouverture d'une demande, accueil, console, cartes → 1 ou 2 rouges chacune. Les autres lecteurs (suspension, export, filtre de la console, vue du prestataire) n'ont pas de test propre à la vente : ils lisent la même portée, et leurs tests de location restent verts.
