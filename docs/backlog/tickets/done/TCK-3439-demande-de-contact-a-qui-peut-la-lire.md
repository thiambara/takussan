---
id: TCK-3439
title: "Demande de contact sans contact principal : prévenir ceux de l'agence qui peuvent la lire, refuser si personne ne le peut"
status: done
phase: P0
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-590]
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#67-propertycontactlead-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [back, leads, notifications, roles, pistes]
---

## Objectif utilisateur

Le visiteur qui écrit à une agence est lu par quelqu'un, ou apprend tout de suite que sa demande ne peut pas partir.

## Contexte

Réf : **P291.03** du fichier de pistes. Pour un bien sans contact principal, `ContactLeadService::agencyReaders()` rendait les administrateurs sans juger leur capacité. Avec un rôle d'administrateur sans `crm.view_all` ni `crm.assign`, l'avis partait à lui seul, qui reçoit 403 sur la demande ; l'agent qui la lit n'était pas prévenu, et une agence où personne ne la lit rendait 201.

## Contraintes strictes (métier)

- TCK-590 : jamais de 201 pour une demande que personne ne lira ; 409 `lead.contact_unavailable` seulement si personne dans l'agence ne peut la lire.
- Lire une demande sans destinataire, c'est tenir `crm.view_all` ou `crm.assign` (`PropertyContactLeadPolicy::view`, TCK-3319).
- Les demandes de visite ne changent pas : tout le personnel actif les traite, sans capacité `crm.*`.

## Delta à produire

- [x] `ContactLeadService::leadRecipientsFor()` : le contact principal, sinon les administrateurs qui lisent la demande, sinon les agents qui la lisent, délégués compris.
- [x] `forProperty()` l'emploie ; `recipientsFor()` et `agencyReaders()` restent aux visites.
- [x] Tests dans `PropertyContactLeadTest`.

## Critères d'acceptation

- [x] AC1 — Administrateur sans les deux capacités et agent au rôle système : 201, avis à l'agent, pas à l'administrateur.
- [x] AC2 — Même administrateur, aucun agent qui lise : 409, rien d'écrit.
- [x] AC3 — `crm.assign` seule suffit, administrateur ou agent ; un administrateur qui lit garde la priorité sur les agents.
- [x] AC4 — Dans les agences d'AC1 et AC2, la demande de visite reste acceptée ; dans celle d'AC1, l'avis va à l'administrateur.

## Hors périmètre

- Les demandes déjà déposées dont l'avis est parti à un administrateur qui ne les lit pas.

## Notes d'implémentation

- Une agence sans administrateur, dont un agent ne tient que `crm.assign`, rendait 409 : elle accepte désormais la demande, puisque cet agent la lit et l'attribue.
- Ablations, une par une : ancienne règle, 3 rouges ; sans `crm.assign`, 1 ; agents non filtrés, 3 ; sans repli vers les agents, 3 ; administrateurs et agents prévenus ensemble, 1 ; visites passées par la même règle, 1.
