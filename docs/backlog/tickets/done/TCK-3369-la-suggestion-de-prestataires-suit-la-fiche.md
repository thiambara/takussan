---
id: TCK-3369
title: "La suggestion de prestataires répond comme la fiche, et dit quand elle n'a pas pu se lire"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3249]
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#21-maintenancerequest-"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [interventions, prestataires, corbeille, back, front, pistes]
---

## Objectif utilisateur

L'agent qui réassigne une intervention voit les prestataires du métier, même si le bien est supprimé ; si la lecture échoue, l'écran le dit.

## Contexte

Réf : **P281.04** du fichier de pistes, `retenu · autonome` (A1 : ADR-0138, point 4 et amendement du 2026-12-23). La suggestion lisait `property()`, nul en corbeille : 403, là où la fiche et l'assignation répondent 200. L'écran rendait toute erreur comme « Aucun prestataire du carnet ne déclare ce métier ».

## Contrat de données

- `GET /api/maintenance-requests/{id}/suggested-providers` : mêmes verdicts que la fiche pour l'équipe ; forme inchangée.

## Contraintes strictes (métier)

- Le locataire et le prestataire restent refusés ; une intervention close d'un bien supprimé aussi.

## Delta à produire

- [x] `SuggestedProvidersController` lit `bienSuivi()`.
- [x] Front : l'échec de lecture se dit par le texte existant `maintenance.files.erreurCourte`, et se relance ; le carnet reste ouvert.

## Critères d'acceptation

- [x] AC1 — Bien supprimé, intervention contestée : suggestion 200 pour l'équipe, et le prestataire suggéré s'assigne.
- [x] AC2 — Locataire, prestataire, et intervention close : 403.
- [x] AC3 — Lecture en 500 : jamais « aucun prestataire » ; un appui la relit.

## Hors périmètre

- Offrir « Réassigner » hors du dispatch et du retard.

## Notes d'implémentation

- La policy `view` pose déjà la relation du bien suivi : lire `$maintenanceRequest->property` passerait aussi. C'est la requête neuve `property()->first()` qui rougit.
- Une relecture en échec garde la dernière liste lue (`lectureManquante`).
