---
id: TCK-3311
title: "Un lien d'action dont le droit est perdu ne montre plus rien de l'objet"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#20-message-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-271--liens-porteurs-dont-lobjet-a-disparu"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
tags: [back, pont, liens-d-action, pistes]
---

## Objectif utilisateur

Une personne qui n'a plus affaire à un bien, une visite ou une intervention n'en apprend plus rien par un ancien lien.

## Contexte

Réf : **P271.02** du fichier de pistes, la part que TCK-3289 laissait au porteur. Règle : ADR-0132 § 5, amendement du
2026-12-23 (« un lien dont le droit est perdu ne montre plus rien »).

## Décision du porteur

un compte qui a perdu le droit sur l'objet (bien transféré ou supprimé, intervention réassignée) et qui ouvre son lien reçoit 410 `action_link.revoked`, sans aucune projection de l'objet ; le lien n'est pas consommé et se rouvre si le droit revient ; « geste plus attendu » (TCK-3289) ne change pas ; tests : chaque geste du registre × réassigné, transféré, bien supprimé → 410 sans titre, quartier ni créneau ; droit rendu → 200 ; spec : ADR-0132 § 5, amendée par la session

## Contrat de données

`GET /api/a/{jeton}` : 410 `action_link.revoked`, que la page sait déjà dire. `POST` et `/code` ne changent pas.

## Delta à produire

- [x] `GestesParLien::aLeDroit()`, lu par `ActionLinkController::show()` avant la projection et avant `opened_at`.
- [x] `GestesParLien::plusAttendu()` ne juge plus que l'état de l'objet.
- [x] Tests : `LienDActionTest`, `SignatureParLienTest`.

## Critères d'acceptation

- [x] AC1 — Bien transféré, bien supprimé, intervention réassignée, partie ou bail disparu → 410 et le seul code, quel que
  soit l'état de l'objet.
- [x] AC2 — Le lien n'est ni consommé, ni révoqué, ni marqué ouvert ; droit rendu → 200, et le geste passe.
- [x] AC3 — Un compte qui garde son droit lit `open` ou `not_expected`, comme avant.

## Hors périmètre

- Le geste (`POST`) d'un compte sans droit garde le refus de l'objet, sans projection (ADR-0132 § 5).

## Notes d'implémentation

- Le bien supprimé se juge à part : la garde d'acteur d'une visite et celle d'une intervention rendue lisent le bien
  corbeille comprise, et l'état des lieux ne regarde que le bail. Sans cette ligne, 5 tests rougissent.
- L'agence qui cesse de confier les visites au bailleur lui retire le droit : son lien rend 410 aussi.
- Quatre ablations, une par garde, toutes rouges.
