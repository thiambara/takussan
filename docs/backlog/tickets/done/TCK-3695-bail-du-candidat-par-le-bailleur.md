---
id: TCK-3695
title: "Le bailleur crée le bail du candidat qu'il a accepté"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#14-lease-"
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-309--champs-décriture-qui-nomment-un-objet-que-lauteur-ne-lit-pas"
tags: [back, front, leases, booking, authorization, pistes]
---

## Objectif utilisateur

Le bailleur qui a accepté une candidature mène « Créer le bail » jusqu'au bail, sans passer par l'agence.

## Contexte

Réf : **P309.01** du fichier de pistes.

## Décision du porteur

> à la création du bail comme à l'aperçu, le bailleur peut citer le client de la réservation citée, s'il lit cette réservation et qu'elle porte sur le bien du bail ; ce client seul, sa fiche restant fermée ; tests : candidat accepté → bail créé par le bailleur ; client d'une réservation d'un autre bien, ou non lue → refus ; spec : ADR-0031, amendée par la session

## Contrat de données

Existant, inchangé : `POST /api/leases` et `POST /api/leases/contract-preview`, avec `booking_id` et `tenant_id` ; `GET /api/bookings/{id}` nomme le client.

## Contraintes strictes (métier)

- ADR-0031, amendement du 2026-12-25, point 1 : ce client seul, et sa fiche reste fermée.
- La réservation doit porter sur le bien du bail et se lire par l'auteur ; la fiche reste de l'agence du bien (TCK-2285).
- L'aperçu et la création jugent par la même méthode.

## Delta à produire

- [x] `ClientCite` : le client de la réservation citée, à côté de `ClientsLisibles`.
- [x] `LeaseService::prepare()` : le locataire lu, ou cité par la réservation.
- [x] Formulaire du bail : le locataire se lit sur la réservation, et non sur sa fiche.
- [x] Tests : `ClientCiteTest`, `CreateLeaseForm.depuis-reservation`.

## Critères d'acceptation

- [x] AC1 — Candidature acceptée par le bailleur, avec et sans agence : aperçu 200, bail 201, fiche du client toujours 403.
- [x] AC2 — Client d'une réservation d'un autre bien (lue ou non), autre client, réservation inconnue ou absente : 403, à la création comme à l'aperçu.
- [x] AC3 — Le formulaire du bailleur nomme le locataire, et ouvre la signature selon son compte.

## Hors périmètre

- Les garants de la candidature : le bail ne reprend que ceux que son auteur lit (TCK-2894).

## Notes d'implémentation

- La règle vaut aussi pour l'agent sans `crm.view_all` : c'est le quatrième geste de P309.04.
- Ablation : l'exception retirée de `LeaseService` → les deux cas « avec et sans agence » rouges ; le locataire non repris de la réservation → les deux cas du formulaire rouges.
