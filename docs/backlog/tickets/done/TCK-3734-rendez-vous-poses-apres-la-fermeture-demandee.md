---
id: TCK-3734
title: "Aucune visite ni aucun séjour ne se pose après la date où un effacement demandé fermera l'agence"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3732]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-318--agence-fermée-par-leffacement-de-son-dernier-administrateur-avec-des-dossiers-en-cours"
tags: [back, visit, booking, agency, account, privacy, pistes]
---

## Objectif utilisateur

Pendant le délai d'un effacement qui fermera l'agence, personne n'obtient un rendez-vous que nul ne tiendra.

## Contexte

Réf : **P318.07** du fichier de pistes. `requestDeletion` ne dit rien aux visites ni aux séjours : à 28 jours de l'effacement, une visite demandée à 29 ou 35 jours était acceptée. La décision du porteur nomme le refus, et exige qu'il ne dise pas sa raison.

## Décision du porteur

> quand l'agence fermerait à l'effacement demandé, une visite ou un séjour posé après cette date est refusé comme un créneau indisponible, sans en donner la raison ; les biens restent en ligne, puisque la demande s'annule encore ; les rendez-vous déjà pris suivent P318.04 ; tests : avant la date → accepté ; après → refus ordinaire ; demande annulée → accepté ; spec : ADR-0048, amendée par la session

## Contrat de données

Refus existants, sans code neuf : 422 `visit.slot_overlap` (demande, planification, confirmation à une autre heure, report) et 422 `booking.dates_unavailable`. Les créneaux d'après la fermeture sortent `available: false`, les nuits sortent occupées du calendrier public.

## Contraintes strictes (métier)

- Aucun code, texte ou champ ne révèle qu'un compte s'efface.
- Les biens restent en ligne ; la demande annulée, tout redevient libre sans autre geste.
- Un rendez-vous déjà pris se confirme encore ; il suit TCK-3732.

## Delta à produire

- [x] `App\Services\Agency\FermetureDemandee` : l'instant où l'agence fermerait, lu dans `ErasedAgencyAdmin::closing()` et `AccountDeletionRequest::terme()`.
- [x] `VisitSchedulingService` : `availableSlots()` et `assertAvantLaFermeture()`.
- [x] `GestesDeLaVisite` : demander, planifier, confirmer, proposer un créneau, déplacer.
- [x] `PropertyAvailabilityService` : `refus()` et `occupiedRanges()`.
- [x] Test : `RendezVousApresLaFermetureTest`.

## Critères d'acceptation

- [x] AC1 — Visite avant l'effacement : 201. Après, à une heure ou par tranche : 422 `visit.slot_overlap`.
- [x] AC2 — La grille des créneaux s'arrête à l'instant de l'effacement.
- [x] AC3 — Séjour fini le jour de l'effacement : 201. Une nuit de plus : 422 `booking.dates_unavailable`, et le calendrier public la rend occupée.
- [x] AC4 — Rendez-vous déjà pris après la date : confirmé. Reporter un autre rendez-vous après la date : refusé.
- [x] AC5 — Demande annulée, ou autre administrateur actif : accepté.

## Hors périmètre

- Deux administrateurs qui demandent tous deux leur effacement : chacun compte encore l'autre, l'agence n'est pas annoncée comme fermante avant le premier effacement.
- Une candidature à la location ou une offre d'achat, qui ne retient aucune nuit.

## Notes d'implémentation

- Hypothèse : un séjour commencé avant l'effacement et fini après est refusé, puisque ses dernières nuits sont d'après la fermeture. La nuit du jour de l'effacement est comptée fermée.
- Hypothèse : le texte de `visit.slot_overlap` (« une autre visite confirmée ») est gardé tel quel. Un code propre à ce cas en dirait la raison.
- Une visite par tranche se confirme en fixant une heure : prise pour après la fermeture, elle n'est pas prise pour un report.
- Ablations : garde du séjour retirée → AC3 rouge ; exception des rendez-vous déjà pris retirée → AC4 rouge.
