---
id: TCK-3855
title: "Les créneaux d'une visite se lisent par la visite, et un bien vendu ou archivé ne se reporte plus"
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
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [api, front, visits, pistes]
---

## Objectif utilisateur

Le visiteur à qui l'on offre « Proposer un autre créneau » peut le faire ; sur un bien parti, il sait pourquoi il ne le peut plus.

## Contexte

Réf : **P327.06** du fichier de pistes. Le droit se jugeait sur la visite seule, mais le dialogue lisait ses créneaux
sur la page publique du bien, qui rend 404 dès qu'il est loué, indisponible, en maintenance, vendu ou archivé. Critères
accordés : V7 et V2.

## Décision du porteur

> bien `rented`, `unavailable` ou `under_maintenance` : le demandeur lit les créneaux de SA visite par une route authentifiée neuve, rattachée à la visite, jugée par `PropertyVisitPolicy::reschedule` et réservée à une visite vivante ; elle rend la forme et la fenêtre de la route publique, heure et libre ou non, rien sur l'occupant ni sur le statut du bien ; le dialogue du visiteur la lit dans tous les cas ; bien `sold` ou `archived` : `abilities.propose` est faux, `proposerUnCreneau()` refuse en 422 à code, la fiche dit que le bien n'est plus disponible et l'annulation reste ; les deux parts se livrent ensemble ; tests : pour chaque statut, `propose = true` implique des créneaux lisibles par le même lecteur ; un tiers → 403 ; `sold` et `archived` → 422, annulation 200 ; textes en `fr` et `en`, texte français en `wo`

## Hypothèses (mode sans humain)

- « Le dialogue du visiteur la lit dans tous les cas » : y compris « Déplacer » sur l'accueil du client, qui ouvre le même dialogue.
- L'occupation jugée reste celle de la route publique (le bien, et son contact principal), non celle de l'agent de la
  visite : la décision accorde la forme et la fenêtre de la route publique, rien de plus.
- Un bien supprimé (corbeille) garde son comportement : l'écran n'offre pas le report.

## Delta à produire

- [x] API : `GET /api/property-visits/{visit}/slots?date=`, jugée par `PropertyVisitPolicy::reschedule`, sur une visite vivante.
- [x] API : `abilities.propose` (fiche et liste) et `can_reschedule` (accueil du client) faux sur un bien vendu ou archivé ; `proposerUnCreneau()` y refuse en 422 `visit.property_closed`, sous le verrou.
- [x] API : `property_no_longer_available` sur la fiche de la visite.
- [x] Front : le dialogue lit les créneaux par la visite et dit la raison d'un refus ; la fiche dit au visiteur que le bien n'est plus disponible.

## Critères d'acceptation

- [x] Pour chaque statut de bien, `propose = true` implique des créneaux lisibles par le même lecteur.
- [x] Un tiers, le personnel compris → 403.
- [x] `sold` et `archived` → 422 à la lecture et au report, annulation 200.
- [x] Les créneaux rendus sont ceux de la route publique, à l'identique.
- [x] Textes en `fr` et `en`, texte français en `wo`.

## Hors périmètre

- Le report par l'agence (`PATCH` de l'heure) sur un bien vendu ou archivé.
- Le rappel de visite d'un bien parti (reste de P327.07).

## Notes d'implémentation

- Ablations : garde du droit retirée, 2 rouges ; refus en 422 retiré, 3 rouges ; texte de la fiche et raison du dialogue
  retirés, 3 rouges.
- `can_reschedule` de l'accueil recopiait la règle du report : il lit désormais `GestesDeLaVisite::peutProposerUnCreneau()`.
  Le bien y est chargé par colonnes choisies : `status` y est ajouté, sans quoi tout bien passait pour encore là.
- La grille du visiteur n'a plus qu'une écriture, `VisitSchedulingService::grilleDuVisiteur()`, lue par la route publique
  et par la visite.
- « Déplacer » ne lit plus la visite au clic pour en tirer le `slug` : le texte de cet échec est retiré, et le témoin de
  non-vacuité d'`ecritures-apres-une-lecture-en-echec` passe de 5 à 4 relectures.
