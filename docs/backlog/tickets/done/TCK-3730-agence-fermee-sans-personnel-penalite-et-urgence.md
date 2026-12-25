---
id: TCK-3730
title: "Une agence fermée où il n'y a plus personne ne fait naître aucune pénalité, et ses pannes urgentes vont à l'assistance"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3726, TCK-3613]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#2-agency"
    - "docs/models-spec.md#21-maintenancerequest-"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-318--agence-fermée-par-leffacement-de-son-dernier-administrateur-avec-des-dossiers-en-cours"
tags: [back, lease, maintenance, agency, pistes]
---

## Objectif utilisateur

Le locataire d'une agence fermée ne paie pas de pénalité pour un loyer que personne ne peut encaisser, et sa panne urgente arrive à quelqu'un.

## Contexte

Réf : **P318.03** du fichier de pistes. Les deux règles ne lisaient que `suspended` ou les administrateurs joignables. Une agence passée `inactive` avec le compte de son dernier administrateur pénalisait donc le locataire, et l'escalade se marquait faite sans destinataire. La règle est au point 4 de l'amendement du 2026-12-25 de l'ADR-0048.

## Décision du porteur

> une agence `inactive` sans aucun personnel actif suit la suspension pour la pénalité et la panne urgente : aucune pénalité ne naît, et l'urgence part à l'assistance Takussan ; une agence `inactive` qui garde du personnel ne change pas ; tests : les deux cas, pénalité et urgence ; spec : ADR-0048, amendée par la session

## Contrat de données

Aucun changement de forme de l'API. L'assistance est l'adresse du réglage `support.email` (TCK-3617).

## Contraintes strictes (métier)

- « Sans personnel » : aucun profil d'administrateur ni d'agent `active`. Un bailleur n'en est pas.
- Une agence `inactive` qui garde du personnel ne change pas, une agence `active` non plus.
- Textes en `fr` et `en` ; `wo` porte le texte français.

## Delta à produire

- [x] `PresenceDansLAgence::fermeeSansPersonnel()`.
- [x] `LateFeeCalculator` : l'agence fermée sans personnel retient la pénalité comme la suspension.
- [x] `UrgenceSansPersonnel::assistance()`, lu par l'alerte (création, passage en urgent) et par `EscalateUrgentMaintenanceJob`.
- [x] `UrgentMaintenanceCreatedNotification` : courriel seul pour l'assistance, avec l'agence, le bien et le numéro de la demande.
- [x] Tests : `AgenceFermeeSansPersonnelTest`.

## Critères d'acceptation

- [x] AC1 — Agence `inactive` sans personnel, loyer non payable en ligne : aucune pénalité.
- [x] AC2 — Agence `inactive` avec un agent : pénalité inchangée.
- [x] AC3 — Panne urgente sans personnel : un courriel à l'assistance, puis un seul à l'escalade.
- [x] AC4 — Panne urgente avec du personnel : rien à l'assistance.
- [x] AC5 — Aucune adresse réglée : l'urgence est dite au journal.

## Hors périmètre

- Le temps de la fermeture rendu à la grâce après une réouverture, comme TCK-3613 le fait pour une suspension levée : l'amendement ne l'écrit pas.
- La relance de retard et l'avis de préavis.
- Le contact de l'assistance affiché à l'écran du locataire.

## Notes d'implémentation

- Hypothèse : « suit la suspension » reprend sa borne, donc un loyer payable en ligne garde sa pénalité (TCK-3613).
- L'action de déploiement `2026-12-25-contact-de-l-assistance-takussan.md` couvre déjà le réglage : sans lui, l'urgence ne part à personne et le journal le dit.
- Ablations : code absent → AC1, AC3 et AC5 rouges ; condition « sans personnel » retirée → AC2 et AC4 rouges.
