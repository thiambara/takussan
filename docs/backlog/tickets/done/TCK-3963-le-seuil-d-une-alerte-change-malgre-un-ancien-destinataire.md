---
id: TCK-3963
title: "Changer le seuil d'une alerte, ou l'éteindre, malgré un ancien destinataire"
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
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#65-thresholdalert-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-343--valeurs-inchangées-que-lenregistrement-rejuge"
tags: [back, alertes, pistes]
---

## Objectif utilisateur

L'administrateur règle ou éteint une alerte même si l'un de ses destinataires a quitté l'agence.

## Contexte

Réf : **P343.04** du fichier de pistes. `PATCH /api/threshold-alerts/{id}` rejugeait le choix enregistré à chaque modification, alors que TCK-2866 ne motive ce jugement que par un changement de mesure ou de choix.

## Delta à produire

- API : `ThresholdAlertController::update` n'appelle `assertChoosable` que si la mesure ou les destinataires diffèrent de ce que l'alerte porte.

## Critères d'acceptation

- [x] Destinataire suspendu : seuil seul, extinction seule, même mesure ou même choix renvoyé dans un autre ordre → 200, choix intact.
- [x] Mesure changée, ou choix changé qui le garde → 422 `threshold_alert.recipient_not_allowed`.

## Hors périmètre

- Le message du refus, qui nomme des numéros de compte.

## Notes d'implémentation

- L'ancien destinataire n'est pas prévenu pour autant : `ThresholdAlertRecipients::forAlert()` l'écarte à chaque déclenchement (test existant).
- Le test neuf rougissait sans le correctif (422 sur le seuil seul) ; les 8 autres de sa classe étaient verts.
