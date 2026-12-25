---
id: TCK-3652
title: "Un rappel de visite manqué se rattrape dans une borne"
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
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [back, visites, notifications, pistes]
---

## Objectif utilisateur

Le visiteur et l'agent reçoivent le rappel de leur visite même si les tâches planifiées se sont arrêtées au moment où il devait partir.

## Contexte

Réf : **P282.09** du fichier de pistes, reste de P282.04 (TCK-3346). Chaque rappel n'était dû que pendant dix minutes : un arrêt plus long le perdait.

## Décision du porteur

> le rappel de 24 h se rattrape pendant 3 h au plus après son heure, celui de 1 h jusqu'à 15 minutes avant la visite ; une visite confirmée moins de 24 h avant ne reçoit que celui de 1 h ; jamais deux fois le même ; `SendTaskDueReminders` ne change pas ; tests : passage manqué puis repris dans la borne → un rappel, au-delà → aucun, visite confirmée 5 h avant → celui de 1 h seul

## Hypothèses (mode sans humain)

- Une visite **déplacée** par l'agence moins de 24 h avant suit la règle d'une visite confirmée moins de 24 h avant : elle n'a manqué aucun passage, et l'avis de déplacement vient de partir. Sans cela, l'élargissement de la borne lui aurait envoyé un rappel de 24 h aussitôt, ce qu'elle ne recevait pas.

## Delta à produire

- [x] `SendPropertyVisitReminders` : une durée de rattrapage par rappel.
- [x] `PropertyVisit::creneauFixeLe()`, et l'heure du déplacement d'une visite confirmée dans `metadata.slot_moved_at`.
- [x] `tests/Feature/Visits/RappelDeVisiteRattrapeTest.php`.

## Critères d'acceptation

- [x] AC1 — Repris 21 h avant la visite, le rappel de 24 h part une fois ; une minute plus tard, aucun.
- [x] AC2 — Repris 15 minutes avant, celui de 1 h part une fois ; une minute plus tard, aucun.
- [x] AC3 — Confirmée 22 h ou 5 h avant, la visite ne reçoit que celui de 1 h.
- [x] AC4 — Sur toute la durée des deux bornes, un passage toutes les cinq minutes n'envoie que deux rappels.

## Hors périmètre

- `SendTaskDueReminders`, que la décision laisse tel quel.

## Notes d'implémentation

- La règle des 24 h est stricte à la seconde. Les tests qui créaient une visite confirmée « dans 24 h » figent donc l'heure : sinon, une seconde passée pendant la création rendrait le rappel non dû.
- Un envoi qui échoue est rejoué à chaque passage de la borne, donc jusqu'à 3 h au lieu de dix minutes. Rien ne part en double : la ligne de cloche s'annule avec la transaction, et la file n'envoie qu'après le commit. Seule la borne des SMS de visite, tenue dans le cache, compte chaque essai.
- Le texte du rappel dit la date et l'heure, jamais « demain » : il reste juste en rattrapage.
- Ablations, toutes rouges : chaque borne raccourcie, chaque borne allongée, la règle des 24 h, la marque d'envoi, l'heure du déplacement.
