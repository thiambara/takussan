---
id: TCK-4033
title: "L'agent désigné d'un bien est noté, chargé du remboursement, et lit l'agenda et la quittance"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#111-avis--réputation"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [back, avis, agenda, documents, reservations, pistes]
---

## Objectif utilisateur

L'agent que l'agence a désigné sur un bien agit et est noté comme tel, sans une acceptation qu'aucun écran ne propose.

## Contexte

Réf : **P341.07** du fichier de pistes. Suite de P341.01 (TCK-3945) : quatre lecteurs demandaient encore `property_collaborators.accepted_at`, que rien n'écrit.

## Décision du porteur

`accepted_at` n'est plus lu nulle part pour un collaborateur `agent` ou `manager` encore personnel actif de l'agence du bien : il peut être noté (`ReviewEligibility`), le bien entre dans son agenda (`CalendarEventCollector`), il ouvre la quittance sous l'espace ouvert de l'agence (`DocumentPdfController`), et la tâche de remboursement lui revient avant l'administrateur (`BookingRefundTaskService`) ; les rôles, l'appartenance et l'espace ouvert restent exigés, et le bailleur n'est jamais noté comme agent ; la capacité de rembourser ne change pas ; la colonne reste en base ; amendement d'ADR-0043 ; tests : agent désigné par la route, jamais par fabrique → noté 201, agenda et quittance lus, tâche à son nom ; parti, suspendu, `viewer` ou `co_owner` → rien ; les tests et le seeder ne posent plus `accepted_at` sur un collaborateur

## Contraintes strictes

- Le rôle `agent` ou `manager`, l'appartenance active au personnel et l'espace ouvert restent exigés.
- Le bailleur n'est jamais noté comme agent.
- La capacité de rembourser ne change pas ; la colonne reste en base.

## Delta à produire

- [x] `ReviewEligibility`, `CalendarEventCollector`, `DocumentPdfController::mayReadReceipts()` et `BookingStakeholders` ne lisent plus `accepted_at` ; `collaborateursAcceptes()` devient `collaborateurs()`.
- [x] Le seeder et les tests ne posent plus `accepted_at` sur un collaborateur.
- [x] `Tests\Concerns\DesignatesPropertyCollaborators` : désigner et ajouter par les routes réelles.
- [x] L'amendement d'ADR-0043 est déjà écrit (2026-12-26).

## Critères d'acceptation

- [x] AC1 — agent désigné par la route → noté (201), agenda et quittance lus, tâche de remboursement à son nom avant l'administrateur.
- [x] AC2 — parti ou suspendu, `viewer` ou `co_owner` → rien.
- [x] AC3 — agent et bailleur de la même agence → jamais noté comme agent.
- [x] AC4 — quittance fermée hors de l'espace ouvert de l'agence.

## Hors périmètre

- Retirer la colonne.
- Un parcours d'acceptation.

## Notes d'implémentation

- Les tests passés aux routes ont rougi avant le correctif sur les quatre lecteurs : avis 403, agenda vide, quittance 403, tâche à l'administrateur.
- Le seeder garde son tirage `mt_rand` : le retirer décalerait la graine de tout ce qui suit.
- Deux tests « collaborateur non accepté » sont retirés : la règle qu'ils tenaient n'existe plus, et leur compte sans profil d'agence est joué par le cas « parti ».
