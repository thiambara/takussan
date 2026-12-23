---
id: TCK-3135
title: "Quatre listes lisent leurs gestes sur l'API : factures d'intervention, réservations, visites, fiche client"
status: done
phase: P2
family: technique
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#77-serviceproviderbill-"
    - "docs/models-spec.md#17-propertyvisit-"
    - "docs/models-spec.md#5-booking"
  adr:
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, web, maintenance, booking, visites, crm, autorisation, pistes]
---

## Objectif utilisateur

Une liste n'offre que les gestes que l'API acceptera.

## Contexte

Réf : **P257.12** du fichier de pistes.

Quatre écrans jugeaient leurs gestes sur le statut, ou sur un champ voisin. Deux refus constatés, sur les factures
d'intervention : « Payer le prestataire » restait offert après le paiement (409
`service_provider_bill.already_in_payout`), et « Valider » l'était au prestataire de la facture (403
`segregation.approve`). L'ADR-0139 § 5 veut qu'une liste serve l'aptitude de ses gestes, sur demande.

## Contraintes strictes (métier)

- Aucun droit et aucun montant ne changent : seuls disparaissent des gestes que l'API refuse.
- Une aptitude vaut le verdict de l'écriture. Sans `abilities`, aucun geste.
- Le nombre de requêtes d'une liste ne dépend pas du nombre de ses lignes.

## Delta à produire

- [x] API, facture d'intervention : `abilities.{validate, reject, pay}` en fiche, et en liste sur `include=abilities`.
- [x] API, réservations : `include=abilities` sert `cancel` en liste.
- [x] API, visites : `fields[property_visits]=…,abilities` sert `cancel` et `propose` en liste.
- [x] API, fiche client : `upcoming_visits[].abilities.confirm` remplace `upcoming_visits[].manage`.
- [x] Front : les quatre écrans lisent ces clés ; `clientPeutAnnuler` disparaît.
- [x] Front : un reversement payé, échoué ou annulé relit les factures d'intervention, donc leur geste « Payer ».

## Critères d'acceptation

- [x] AC1 — Facture d'intervention : chaque aptitude est le verdict de son geste, reversement en cours et prestataire
      lecteur compris, en liste comme en fiche.
- [x] AC2 — « Annuler » de « Mes réservations », « Annuler » et « Proposer » de « Mes visites » valent ceux de la fiche.
- [x] AC3 — « Confirmer » de la fiche client vaut celui de la visite, état compris.
- [x] AC4 — Sans la demande explicite, une liste ne sert aucune aptitude.

## Hors périmètre

- **Payer une facture refacturable** : l'API l'accepte, l'écran ne l'offre pas. Il garde sa condition : ouvrir un geste
  d'argent est une décision du porteur.
- Les gestes du reversement lui-même (P257.11, à valider).

## Notes d'implémentation

- L'annulation d'une réservation est jugée une fois par combinaison (agence, titulaire, client), pas par ligne : la
  policy relit l'agence à chaque appel, et la liste du personnel devenait N+1.
- Les listes relisent leurs lignes par leur clé : sous `fields[…]`, une ligne ne porte pas toujours les colonnes jugées.
- Sept ablations côté API, toutes rouges : reversement en cours, facture du lecteur, état d'une visite, « Proposer » à
  tous, « Annuler » au seul demandeur, état d'une réservation, état d'une visite de la fiche client. Côté front, les
  17 cas neufs ou adaptés étaient rouges avant le correctif.
