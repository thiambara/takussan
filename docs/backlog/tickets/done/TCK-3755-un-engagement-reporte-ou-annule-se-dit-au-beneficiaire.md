---
id: TCK-3755
title: "Un engagement reporté ou annulé se dit à son bénéficiaire"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0130-l-engagement-est-un-objet-du-fil.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-321--gestes-que-seul-un-événement-du-fil-annonce"
tags: [back, front, messaging, notifications, pistes]
---

## Objectif utilisateur

Une personne à qui l'on a promis un passage n'attend pas une promesse reportée ou annulée.

## Contexte

Réf : **P321.08** du fichier de pistes. Le report et l'annulation n'écrivaient qu'un événement muet dans le fil. L'ADR-0130 § 4 porte la règle depuis son amendement du 2026-12-25.

## Décision du porteur

> quand une personne reporte ou annule une promesse, le bénéficiaire reçoit un avis par cloche et e-mail, avec la nouvelle date en cas de report, jamais l'auteur du geste ; aucun non-lu ; rien sans bénéficiaire, ni pour une promesse annulée par la clôture de son objet ; tests : report et annulation par le porteur de la promesse → un avis au bénéficiaire, aucun à l'auteur ; objet clos → aucun avis ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0130 § 4, écrite par la session

## Contrat de données

- Deux codes d'avis neufs : `commitment.rescheduled` (titre, nouvelle échéance) et `commitment.cancelled` (titre) ; cible : le fil ; interrupteur `message_received`, celui de l'avis de la carte qui note l'engagement.

## Contraintes strictes (métier)

- Jamais l'auteur du geste ; aucun non-lu.
- Rien sans bénéficiaire, ni pour un engagement annulé par la clôture de son objet.

## Delta à produire

- [x] `AvisDEngagement`, appelé par `CommitmentController::update` (échéance changée) et `cancel`.
- [x] Textes `fr`, `en` ; `wo` porte le texte français.
- [x] Tests : `ReporterUnEngagementTest`, `ClotureDesEngagementsTest`, `FormeDesDatesDeNotificationTest`.

## Critères d'acceptation

- [x] AC1 — reporté puis annulé par le porteur : un avis au bénéficiaire, avec la nouvelle date pour le report ; aucun à l'auteur ; 0 non-lu.
- [x] AC2 — titre seul, même échéance, sans bénéficiaire : aucun avis.
- [x] AC3 — objet clos : aucun avis.

## Hors périmètre

- La confirmation à une autre date, que la personne qui a noté l'engagement n'apprend pas.

## Notes d'implémentation

- Hypothèse : un bénéficiaire qui a quitté le fil n'est pas avisé, puisque l'avis mène à un fil qu'il ne lit plus.
- Ablation : sans l'exclusion de l'auteur ni celle du participant parti, 2 tests rougissent.
