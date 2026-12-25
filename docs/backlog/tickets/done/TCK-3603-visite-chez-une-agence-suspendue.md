---
id: TCK-3603
title: "Une visite chez une agence suspendue s'annule, et n'est plus rappelée"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3601]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [back, visites, notifications, suspension, pistes]
---

## Objectif utilisateur

Le visiteur ne se déplace pas pour rien : il apprend que la visite n'est pas assurée, et peut l'annuler.

## Contexte

Réf : **P295.07** du fichier de pistes. ADR-0048, amendement du 2026-12-25, points 2 et 6.

## Décision du porteur

> le visiteur annule sa visite quand l'agence est `suspended` ; aucun rappel ne part pour cette visite, sans poser sa marque, pour qu'il parte si la levée précède la fenêtre ; à sa place, un avis unique : l'agence est suspendue et la visite n'est pas assurée ; tests : visite confirmée, agence suspendue → aucun rappel, un seul avis, annulation 200 ; levée avant la fenêtre → rappel ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0048 § 5, écrite ou amendée par la session

## Contraintes strictes (métier)

- Le demandeur de la visite seul (visiteur, ou client de la fiche) l'annule ; tout autre geste reste refusé.
- L'avis ne donne pas le motif de la suspension, et ne part qu'une fois par visite et par créneau.

## Delta à produire

- [x] `property-visits.cancel` par le demandeur reste ouvert dans l'agence suspendue.
- [x] `SendPropertyVisitReminders` : le code `visit.agency_suspended` au visiteur, à la place du rappel.
- [x] Textes API et cloche, `fr`, `en`, et `wo` en français.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Agence suspendue : le demandeur annule → 200 ; l'agent et tout autre geste → 423.
- [x] AC2 — Aux deux fenêtres du rappel : aucun rappel, un seul avis au visiteur, aucune marque de rappel posée.
- [x] AC3 — Suspension levée avant la fenêtre → le rappel part, sans avis.

## Hors périmètre

- L'avis envoyé au moment de la suspension (P295.05).

## Notes d'implémentation

- L'avis suit la règle des canaux du rappel (préférence, relais mobile, borne des SMS au contact sans compte) ; `VisitNotifier::reminderToContact()` prend le code en paramètre au lieu d'être recopié.
- L'avis a sa propre marque (`agency_suspended_sent_at`) : poser celle du rappel l'aurait perdu à la levée. Elle tombe avec les autres quand l'heure change.
- L'agent ne reçoit ni rappel ni avis : il est du personnel de l'agence suspendue, qui le sait déjà.
- Ablation : sans les deux correctifs, 4 rouges sur 6 (rappel parti, avis absent, annulation 423) ; avec, 72 verts sur les onze classes jouées.
- Le wolof porte le texte français, comme la décision le demande.

