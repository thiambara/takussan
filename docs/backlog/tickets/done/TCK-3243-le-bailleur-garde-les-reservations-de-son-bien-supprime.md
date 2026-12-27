---
id: TCK-3243
title: "Le bailleur garde ses droits sur les réservations de son bien supprimé"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-267--écritures-jugées-sur-un-parent-mis-en-corbeille"
tags: [reservations, droits, corbeille, back, pistes]
---

## Objectif utilisateur

Le bailleur qui a supprimé son bien lit encore ses réservations, refuse une demande, annule et rembourse un acompte.

## Contexte

Réf : **P267.04** du fichier de pistes. Règle générale : ADR-0138, amendée — supprimer un bien ne change pas qui agit sur ses lignes.

**Décision du porteur** : « le bailleur garde ses droits sur les réservations de son bien supprimé, avec ou sans agence : lire (liste et fiche), refuser, annuler, rembourser ; la confirmation reste refusée (P267.06) ; un autre bailleur reste refusé ; tests : bailleur et annonceur sans agence × les quatre gestes × bien supprimé ; spec : ADR-0138, amendée par la session »

## Contrat de données

- `GET /api/bookings`, `GET /api/bookings/{booking}`, `POST …/reject`, `POST …/cancel`, `POST /api/booking-payments/{payment}/refund` : mêmes réponses, bien en place ou en corbeille.

## Contraintes strictes (métier)

- La liste et la fiche appliquent la même règle (ADR-0138).
- Le bailleur suspendu dans l'agence garde la lecture et perd les gestes, bien supprimé compris.
- L'annulation par le bailleur s'inscrit comme la sienne, pas comme celle de l'agence.

## Delta à produire

- [x] Un seul lecteur du bien, corbeille comprise, pour la policy, l'argent et la liste.

## Critères d'acceptation

- [x] AC1 — Bailleur d'agence et annonceur sans agence : liste, fiche, refus, annulation et remboursement passent, bien supprimé.
- [x] AC2 — Un autre bailleur reste refusé partout.
- [x] AC3 — Le bailleur suspendu lit et n'agit pas.

## Hors périmètre

- La confirmation d'une demande sur un bien supprimé : P267.06.

## Notes d'implémentation

- Le bien se lit par `ReservationsLisibles::bien()`, corbeille comprise, sans reposer la relation sur le modèle (forme d'`InventairesLisibles`).
- `QuiPeutLireTest::test_reservations` tenait l'ancienne règle (« la corbeille lui retire ») : sa ligne « bien en corbeille » admet désormais le bailleur.
- Ablation (relecture sans la corbeille) : 3 tests rouges sur 9 (bailleur d'agence, annonceur sans agence, bailleur suspendu).
