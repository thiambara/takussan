---
id: TCK-4089
title: "Une demande acceptée mène au contrat, ou s'annule"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  adr:
    - "docs/adr/0110-la-candidature-et-l-offre-portent-leurs-conditions-et-leur-dossier.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-389--candidature-ou-offre-acceptée-sans-contrat-ensuite"
tags: [api, front, reservations, ventes, pistes]
---

## Objectif utilisateur

Une candidature ou une offre acceptée se transforme en contrat, ou s'annule ; elle ne reste plus ouverte pour toujours.

## Contexte

Réf : **P389.01**, **P389.02**, **P389.03** du fichier de pistes. Passé la date souhaitée, une demande acceptée ne s'annulait plus, et une offre acceptée n'avait aucune suite.

## Décision du porteur (déléguée)

> Une demande acceptée s'annule à la main ; rien ne l'annule tout seul.

## Contraintes strictes (métier)

- La règle du séjour commencé ne change pas.
- L'offre d'un autre acheteur n'est pas terminée par ce contrat.

## Delta à produire

- [x] `GestesDeLaReservation::annulable()` : la date ne compte que pour un séjour.
- [x] `peutCreerLeBail()` vaut pour une offre acceptée sur un bien à vendre ; `LeaseService` reprend le prix convenu et refuse une offre close.
- [x] L'activation d'une vente termine les offres ouvertes de l'acheteur.
- [x] Front : « Créer le contrat de vente » et formulaire prérempli.

## Critères d'acceptation

- [x] AC1 — Candidature ou offre acceptée, date passée → annulable ; séjour commencé → non.
- [x] AC2 — Offre acceptée → contrat de vente au prix convenu.
- [x] AC3 — Offre close → refus `lease.booking_closed`.
- [x] AC4 — Vente signée → offre de l'acheteur terminée, celle d'un autre inchangée.

## Hors périmètre

- Annulation automatique d'une demande acceptée.
