---
id: TCK-4086
title: "Un membre de l'agence ne décide pas de son propre dossier"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-386--membre-du-personnel-partie-à-un-dossier-de-sa-propre-agence"
tags: [api, droits, baux, reservations, factures, etats-des-lieux, pistes]
---

## Objectif utilisateur

Quand un membre de l'agence loue, demande ou achète un bien de cette agence, quelqu'un d'autre décide.

## Contexte

Réf : **P386.01**, **P386.02**, **P386.03**, **P386.04**, **P386.05** du fichier de pistes. Le personnel gardait tous les gestes de l'agence sur le dossier dont il est le client : loyer noté payé, caution rendue, demande acceptée, bail signé des deux côtés.

## Décision du porteur (déléguée)

> La règle vaut aussi pour l'administrateur, et pour une agence d'un seul membre : le bailleur ou la console décide alors.
>
> Aucune exception ni réglage d'agence.

## Contraintes strictes (métier)

- Aucun droit de client n'est retiré : payer, donner congé, annuler sa demande, signer en locataire.
- Les droits du bailleur et de la console ne changent pas.

## Delta à produire

- [x] `BasePolicy::agitPourLAgence()` et `estLeClient()`, lus par les règles du bail, de l'échéance, de la réservation, de la facture et de l'état des lieux.
- [x] `LandlordSignatory`, `BookingMoneyAccess` : même exclusion.
- [x] `LeaseService` : 403 `lease.own_tenant`.
- [x] `NotifyOnBookingRequested` : repli sur les administrateurs.
- [x] ADR-0031 : amendement du 2026-12-27.

## Critères d'acceptation

- [x] AC1 — Administrateur locataire → aucun geste de gestion, congé possible, encaissement 403 ; un collègue garde tout.
- [x] AC2 — Son propre bail → 403 ; par un collègue → 201.
- [x] AC3 — Sa demande → ni accepter, ni encaisser, ni rembourser ; annuler et payer restent.
- [x] AC4 — Sa facture → payable, jamais notée payée par lui ; son état des lieux → signé en locataire seulement.

## Hors périmètre

- Les interventions demandées par un membre qui est locataire.
