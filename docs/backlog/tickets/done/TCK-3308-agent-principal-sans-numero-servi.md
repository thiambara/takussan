---
id: TCK-3308
title: "Le panneau « Agent principal » signale une annonce sans aucun numéro"
status: done
phase: P1
family: applicatif
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-278--ce-que-les-écrans-promettent-dun-numéro-de-téléphone"
tags: [back, front, i18n, contact, pistes]
---

## Objectif utilisateur

Une agence qui confie un bien à un agent sans numéro vérifié sait que personne ne peut appeler depuis l'annonce.

## Contexte

Réf : **P278.07** du fichier de pistes. Critère accordé : V7.

## Décision du porteur

> le panneau « Agent principal » signale que le numéro ne s'affiche pas : `primary_contact` rend un booléen `has_phone`, calculé par `PropertyContactNumbers::hasPhone()` (la règle de la fiche publique, contacts sur place compris), jamais le numéro ; faux, le panneau affiche, en `fr` : « Aucun numéro ne s'affiche sur l'annonce : le numéro de ce contact n'est pas vérifié. », en `en` : « No number is shown on the listing: this contact's number is not verified. », et le texte français en `wo` ; la désignation reste permise et le bien reste en ligne ; tests : agent désigné sans numéro vérifié → `has_phone` faux et panneau averti, numéro vérifié ou contact sur place → rien ; reste : l'avertissement de la liste des biens, qui ne regarde que la personne connectée

## Contrat de données

`GET /api/properties/{id}/collaborators` et `PUT …/collaborators/{c}/primary` : `primary_contact.has_phone`, booléen neuf.

## Contraintes strictes (métier)

- `primary_contact` ne porte jamais le numéro.
- La règle est celle de la fiche publique, `PropertyContactNumbers::hasPhone()`, contacts sur place compris.

## Delta à produire

- [x] `PropertyCollaboratorController::collaboratorsPayload()` rend `has_phone`.
- [x] Le panneau le signale quand il est faux, en `fr` et en `en` ; `wo` porte le texte français (wolof en pause).
- [x] Tests : `PrimaryAgentDesignationTest`, `PropertyCollaboratorsPanel.test.tsx`, `ContactsSurPlaceDuBien.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Agent désigné sans numéro vérifié → `has_phone` faux, panneau averti, désignation acceptée.
- [x] AC2 — Numéro vérifié ou contact sur place → `has_phone` vrai, rien dans le panneau.

## Reste à faire

- l'avertissement de la liste des biens, qui ne regarde que la personne connectée

## Hors périmètre

- Refuser la désignation ou retirer le bien de la ligne.

## Notes d'implémentation

- Les contacts sur place s'éditent sur la même fiche : leur enregistrement périme désormais la lecture du panneau,
  sinon l'avertissement resterait affiché après l'ajout d'un gardien.
- `hasPhone()` ne compte les contacts sur place que s'ils sont chargés : la charge utile les charge (une requête de plus).
- Ablations, chacune remise : contacts non chargés → 1 rouge ; présence du numéro sans sa vérification → 1 ; panneau
  qui ne signale jamais → 3 ; qui signale toujours → 2.
- `PropertyCollaboratorsPanel.test.tsx` est passé au harnais commun (`rendre`, `doublerLApi`).
