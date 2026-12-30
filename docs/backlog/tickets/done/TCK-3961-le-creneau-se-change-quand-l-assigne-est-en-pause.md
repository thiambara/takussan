---
id: TCK-3961
title: "Le créneau d'une intervention se change quand son prestataire est en pause ou son agent bloqué"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#21-maintenancerequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-343--valeurs-inchangées-que-lenregistrement-rejuge"
tags: [back, front, maintenance, pistes]
---

## Objectif utilisateur

Le donneur d'ordre déplace un passage sans être refusé pour un assigné auquel il n'a pas touché.

## Contexte

Réf : **P343.01** du fichier de pistes. « Enregistrer » envoyait toujours l'assigné et le créneau, et la règle de la requête rejugeait l'assigné inchangé.

## Delta à produire

- API : `AssignableProvider` n'examine pas l'assigné que la demande porte déjà ; un assigné inchangé n'est pas une assignation.
- Front : « Prestataire et créneau » n'envoie que ce que la personne a changé ; un champ non touché suit la fiche relue.

## Critères d'acceptation

- [x] Assigné en pause, bloqué ou supprimé, inchangé, et créneau neuf → 200, créneau écrit, acceptation gardée.
- [x] Un autre compte non assignable → 422 sur `assigned_to`.
- [x] Créneau seul changé → corps sans `assigned_to` ; assigné seul changé → corps sans `scheduled_at` ; rien de changé → aucun envoi.

## Reste à faire

- Dire à côté du nom que l'assigné est en pause ou suspendu : un texte neuf (V7), non confié.

## Notes d'implémentation

- Le contrôleur compare à l'assigné lu par la requête, et non à la ligne relue sous verrou : la règle n'ayant pas jugé cet assigné, le réécrire écraserait une réassignation faite entre-temps par un compte non vérifié. Ce croisement n'est pas joué par un test.
- Ablation : sans le correctif de l'API, 3 rouges sur 15 (`MaintenanceAssignableProviderTest`) ; composant d'avant remis, 5 rouges sur 13 (`MaintenanceAssignmentBlock.test`).
- `MaintenanceAssignmentBlock.test` passe au harnais TCK-3010 (`rendre`, `doublerLApi`), à la place des doublures de hooks.
