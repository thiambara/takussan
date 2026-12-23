---
id: TCK-3249
title: "Une intervention d'un bien supprimé se mène à son terme"
status: done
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

- [x] `MaintenanceRequest::bienSuivi()` : le bien, corbeille comprise tant que l'intervention n'est pas terminale.
- [x] `InterventionsLisibles` (deux faces) et `MaintenanceRequestPolicy` le lisent.
- [x] Les règles qui dépendent du bien le lisent aussi : plafond, gel, avis, facture, devise, relance, créneau.

## Critères d'acceptation

- [x] AC1 — Bien supprimé, intervention rendue puis contestée : le prestataire la termine ; l'équipe ou le bailleur l'annule ; rendue, l'équipe la clôt.
- [x] AC2 — Agent parti, autre prestataire, autre bailleur → 403, et absents de la liste.
- [x] AC3 — Le plafond du bailleur refuse encore un coût trop haut ; la facture porte l'agence et le bien ; les donneurs d'ordre sont prévenus.
- [x] AC4 — Close ou annulée : seul le demandeur la lit.
- [x] AC5 — Liste et fiche se répondent, sans requête par ligne.

## Notes d'implémentation

- `refresh()` remet la relation `property` à nul sur un bien supprimé : les règles appellent `bienSuivi()`, jamais `$mr->property`.
- Relances, demandes de créneau et devise du devis passent aussi par `bienSuivi()`, sans test propre à ce ticket.
- `QuiPeutLireTest` codait l'ancienne règle sur deux lignes ; leur attendu suit la décision.
- Ablations (10 tests) : `bienSuivi()` 8 rouges ; face SQL 2 ; plafond 1 ; facture 1 ; chargement de la liste 1 ; avis 1. Pour le plafond et les avis, une seule lecture retirée ne rougit pas : la voisine pose déjà la relation.
