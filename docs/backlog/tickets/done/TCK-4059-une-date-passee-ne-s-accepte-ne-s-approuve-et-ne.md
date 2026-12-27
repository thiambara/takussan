---
id: TCK-4059
title: "Une date passée ne s'accepte, ne s'approuve et ne se signe plus"
status: done
phase: P1
family: full
estimate: L
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
    - "docs/features.md#14-location-longue-durée-baux"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-359--gestes-acceptés-sur-un-objet-dont-la-date-est-passée"
tags: [api, front, interventions, baux, messages, pistes]
---

## Objectif utilisateur

Un geste qui n'a plus de sens parce que sa date est passée est refusé, et l'écran le dit avant le clic quand il le peut.

## Contexte

Réf : **P359.01**, **P359.02**, **P359.03**, **P359.04**, **P359.05** du fichier de pistes. Une intervention s'acceptait pour un jour écoulé, un bail terminé se signait, un devis expiré proposait « Approuver ».

## Décision du porteur (déléguée)

> Revient sur un critère de TCK-4044 : un passage d'un jour passé ne s'accepte plus tel quel par le lien ; le jour même, si.
>
> Dans l'application, le nouveau créneau se propose par le bouton de P354.06 : les deux changements vont ensemble.
>
> Le bail terminé garde la voie du papier ; la signature par code, qui l'activerait pour une nuit, est fermée.
>
> Un devis expiré se refuse encore, ce qui permet au prestataire d'en envoyer un nouveau.

## Contraintes strictes (métier)

- Le jour même reste accepté.
- Ni l'affectation d'une intervention ni les propositions de créneau ne changent (P354).
- Le contrat déjà signé sur papier d'un bail repris s'enregistre toujours (ADR-0152).

## Delta à produire

- [x] `MaintenanceRequestService::accept` : 422 `maintenance.slot_passed` sans nouveau créneau ; le lien rend l'état `time_passed`.
- [x] `abilities.can_approve_quote` et trois écrans du devis.
- [x] `LeaseSignatureService` : 422 `lease_signature.term_over` à la demande, au code et à la signature.
- [x] Carte d'un engagement : « Proposer une autre date » en premier quand l'échéance est passée.
- [x] Délégation de rôle et mise en avant : la fin n'est pas déjà passée.

## Critères d'acceptation

- [x] AC1 — Passage d'un jour passé → 422, avec un nouveau créneau → 200, le jour même → 200.
- [x] AC2 — Lien : la page dit que le jour est passé, et ressert après un nouveau passage.
- [x] AC3 — Devis expiré → « Refuser » seul, et la phrase qui l'explique.
- [x] AC4 — Bail fini la veille → aucune demande, aucun code, aucune signature ; son dernier jour → demande admise.
- [x] AC5 — Délégation finie hier → 422, finissant ce soir → 201.

## Hors périmètre

- Consigner un passage déjà fait par la mise à jour d'une intervention : voulu.
