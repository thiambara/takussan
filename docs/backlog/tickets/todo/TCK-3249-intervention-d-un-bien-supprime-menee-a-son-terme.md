---
id: TCK-3249
title: "Une intervention d'un bien supprimé se mène à son terme"
status: todo
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-267--écritures-jugées-sur-un-parent-mis-en-corbeille"
tags: [interventions, corbeille, droits, back, pistes]
---

## Objectif utilisateur

Quand le locataire conteste une réparation après la suppression du bien, quelqu'un peut encore la finir, l'annuler ou la clore.

## Contexte

Réf : **P267.03** du fichier de pistes. La suppression annule les interventions ouvertes et laisse les rendues. Le locataire pouvait encore contester ; l'équipe, le bailleur et le prestataire, jugés sur un bien devenu nul, étaient refusés partout, et l'intervention restait `in_progress` pour toujours.

**Décision du porteur** : « l'équipe de l'agence, le bailleur et le prestataire assigné gardent leurs droits sur l'intervention d'un bien supprimé jusqu'à sa clôture : lire, terminer, annuler, clore, selon les mêmes règles que bien en place ; la contestation du locataire reste permise ; tests : bien supprimé, intervention rendue puis contestée → terminée ou annulée par un acteur en place, agent parti et autre prestataire refusés, parité liste et fiche ; spec : ADR-0138, amendée par la session »

**Hypothèse** : « jusqu'à sa clôture » se lit à la lettre. Une fois `closed` ou `cancelled`, l'intervention d'un bien supprimé n'est plus lue que par le demandeur, comme avant ce ticket.

## Contrat de données

- `GET /api/maintenance-requests` et `GET …/{id}` : l'équipe, le bailleur et le prestataire assigné lisent l'intervention non terminale d'un bien supprimé ; `property` porte ce bien.
- `PUT …/status`, `POST …/complete` : mêmes verdicts que bien en place.

## Contraintes strictes (métier)

- L'agent parti, un autre prestataire et un autre bailleur restent refusés.
- Le plafond de travaux du bailleur, le gel d'une agence suspendue, les avis et la facture du prestataire tiennent comme bien en place.
- La liste ne relit pas le bien ligne par ligne.

## Delta à produire

- [ ] `MaintenanceRequest::bienSuivi()` : le bien, corbeille comprise tant que l'intervention n'est pas terminale.
- [ ] `InterventionsLisibles` (deux faces) et `MaintenanceRequestPolicy` le lisent.
- [ ] Les règles qui dépendent du bien le lisent aussi : plafond, gel, avis, facture, devise, relance, créneau.

## Critères d'acceptation

- [ ] AC1 — Bien supprimé, intervention rendue puis contestée : le prestataire la termine ; l'équipe ou le bailleur l'annule ; rendue, l'équipe la clôt.
- [ ] AC2 — Agent parti, autre prestataire, autre bailleur → 403, et absents de la liste.
- [ ] AC3 — Le plafond du bailleur refuse encore un coût trop haut ; la facture porte l'agence et le bien ; les donneurs d'ordre sont prévenus.
- [ ] AC4 — Close ou annulée : seul le demandeur la lit.
- [ ] AC5 — Liste et fiche se répondent, sans requête par ligne.

## Notes d'implémentation

_(à remplir par implementing-specs)_
