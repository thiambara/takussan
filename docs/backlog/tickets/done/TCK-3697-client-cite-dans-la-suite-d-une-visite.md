---
id: TCK-3697
title: "L'agent sans vue sur tout le CRM enchaîne sur le client de la visite ou de la candidature qu'il lit"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-309--champs-décriture-qui-nomment-un-objet-que-lauteur-ne-lit-pas"
tags: [back, front, visits, booking, crm, authorization, pistes]
---

## Objectif utilisateur

Après une visite dont il est l'agent, l'agent sans `crm.view_all` pose la relance, saisit la demande et planifie la seconde visite du client, sans qu'on lui ouvre la fiche. Un refus dit la vraie raison.

## Contexte

Réf : **P309.04** du fichier de pistes.

## Décision du porteur

> une seule règle pour les quatre gestes : le client porté par une visite ou une candidature que l'auteur lit se cite dans la suite de cet objet, sans ouvrir la fiche ; le motif d'un refus dit la vraie raison ; tests : les quatre gestes depuis un objet lu → acceptés ; depuis un objet non lu → refus ; la fiche reste 403 ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0031, amendée par la session

## Contrat de données

`POST /api/property-visits`, `POST /api/bookings` et `POST /api/tasks` acceptent deux champs facultatifs, `from_visit_id` et `from_booking_id` (entiers) : l'objet d'où vient le geste. Une réservation citée doit être une candidature.

Codes neufs : `booking.customer_unavailable` (403), `lease.tenant_unavailable` (403), `task.parent_unavailable` (404) ; la visite garde son 422 sur `customer_id`, avec un autre texte.

## Contraintes strictes (métier)

- ADR-0031, amendement du 2026-12-25, point 1 : ce client seul, et sa fiche reste fermée.
- Réservé au personnel actif de l'agence de la fiche : le bailleur lit la visite de son bien, et n'écrit pas dans le CRM.
- Un objet absent, non lu, d'un autre client ou d'une autre nature rend le refus d'un client inconnu, au même corps (TCK-3472).

## Delta à produire

- [x] `ClientCite::dansLaSuiteDe()` : la règle commune ; `CiteUnObjet` : les deux champs, sans `exists`.
- [x] Lu par `ClientDeLAgence`, `BookingService::create()` et `TaskController::store()`.
- [x] « Et maintenant ? » et « Passer » envoient la visite d'où ils viennent.
- [x] Textes des refus en `fr` et `en`, texte français en `wo` ; la clé `visits.customer_not_in_agency` devient `visits.customer_unavailable`.
- [x] Tests : `ClientCiteTest`, `compte-rendu`.

## Critères d'acceptation

- [x] AC1 — Depuis une visite lue, puis depuis une candidature lue : seconde visite, candidature et tâche → 201 ; bail depuis la candidature → 201 ; fiche → 403.
- [x] AC2 — Objet inconnu, d'une autre agence, d'un autre client, ou séjour : 422, 403 et 404, au corps d'un client inconnu.
- [x] AC3 — Le bailleur, sur la visite de son bien : tâche → 404.
- [x] AC4 — La relance, l'offre et la seconde visite partent avec `from_visit_id`.

## Hors périmètre

- Aucun écran ne propose de tâche ni de visite depuis une candidature : `from_booking_id` n'a pas encore d'appelant dans le front.
- « Proposer d'autres biens » et l'étape du client restent fermés à qui ne lit pas la fiche.
- La tâche créée garde son libellé de client vide pour cet agent (P309.05).

## Notes d'implémentation

- Le texte wolof de l'ancienne clé disait la même raison fausse : clé neuve, donc texte français en `wo`.
- `LeaseExistenceOracleTest` comparait le refus du client à celui du garant : chacun a désormais son motif, et l'absent reste comparé au tiers dans les deux cas.
- Ablation : règle à `false` → 2 rouges ; sans la garde du personnel → 1 rouge ; sans la lecture de l'objet → 2 rouges ; `from_visit_id` retiré de l'écran → 1 rouge.
