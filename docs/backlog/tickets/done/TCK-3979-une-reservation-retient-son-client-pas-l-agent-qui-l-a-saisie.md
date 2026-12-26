---
id: TCK-3979
title: "Une réservation ouverte retient l'effacement de son client, pas celui de l'agent qui l'a saisie"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-345--effacement-décidé-par-la-plateforme-sur-un-compte-qui-ne-peut-plus-agir"
tags: [api, rgpd, account, booking, pistes]
---

## Objectif utilisateur

Un agent part, ou est effacé, sans annuler les réservations qu'il a saisies pour ses clients ; le client, lui, reste tenu par la sienne.

## Contexte

Réf : **P345.01** du fichier de pistes. L'obligation « réservation en cours » lisait l'auteur de la saisie (`created_by_id`). L'amendement d'ADR-0048 du 2026-12-26 (point 1) est déjà écrit.

## Décision du porteur

> une réservation ouverte retient le client de la réservation (`customer.user_id`), et non la personne qui l'a saisie ; sans fiche client reliée à un compte, elle ne retient que l'auteur qui n'est pas du personnel de l'agence du bien ; même règle pour la demande de la personne, pour la plateforme et pour le registre ; amendement d'ADR-0048 ; tests : agent auteur → aucune obligation, bloqué, retiré ou actif ; client d'une réservation saisie par l'agence → obligation ; client qui a réservé seul → inchangé

## Contraintes strictes (métier)

- Une seule règle pour la demande de la personne, pour la plateforme et pour le registre.
- Qui a réservé seul reste retenu comme aujourd'hui.

## Delta à produire

- [x] `AccountDeletionService::collectOpenObligations()` : la réservation ouverte se juge sur le client ; sans fiche reliée à un compte, sur l'auteur qui n'est pas du personnel de l'agence du bien.
- [x] `ObligationsDEffacementTest`, classe de ce qui retient un effacement.

## Critères d'acceptation

- [x] AC1 — Agent auteur, actif, bloqué ou retiré → aucune obligation, effacement 202.
- [x] AC2 — Client d'une réservation saisie par l'agence → obligation, jusqu'à la fin de la réservation.
- [x] AC3 — Client qui a réservé seul → inchangé.

## Hors périmètre

- Aucune tâche ne clôt une candidature ou une offre confirmée : elle retient son client jusqu'à ce que l'agence la termine ou l'annule.

## Notes d'implémentation

- « Du personnel » se lit profils clos compris : le retrait d'un membre supprime son profil en douceur, et l'agent retiré restait sinon retenu.
- Un agent qui réserve dans une autre agence, sans fiche reliée, y est un client.
- Avant correctif, 4 tests rouges sur 5. Ablation de la seule exclusion du personnel : 1 rouge, la réservation d'un client sans compte.
