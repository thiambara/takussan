---
id: TCK-4003
title: "Le coffre dit qu'une pièce remplacée sans nouvelle date n'aura plus d'échéance"
status: done
phase: P3
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#22-document-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-347--valeurs-quun-geste-envoie-doffice-sans-lire-celle-de-lobjet"
tags: [front, documents, coffre, pistes]
---

## Objectif utilisateur

Une personne ne perd pas son rappel d'expiration sans le savoir.

## Contexte

Réf : **P347.06** du fichier de pistes. « Remplace … qui expire » est activé d'avance. Une nouvelle version envoyée sans date vide l'échéance de la pièce (TCK-2300), donc son rappel, et l'écran ne le disait pas.

## Décision du porteur (déléguée)

> au coffre, quand l'interrupteur « Remplace … qui expire » est actif et que le champ d'expiration est vide, une phrase sous l'interrupteur dit que, sans nouvelle date, la pièce n'aura plus d'échéance ; elle disparaît dès qu'une date est saisie ou lue sur la photo, ou que l'interrupteur est coupé ; l'envoi n'est pas bloqué, l'ancienne échéance n'est pas préremplie et l'API ne change pas ; texte neuf en `fr` et `en`, texte français en `wo` ; tests : phrase présente sans date, absente avec une date, absente interrupteur coupé ; reste : la durée proposée au renouvellement d'un bail, les lignes du devis refusé reprises dans le nouveau, et le moyen de paiement présélectionné à l'encaissement d'un loyer et d'un acompte

## Delta à produire

- Une phrase sous l'interrupteur de remplacement.
- Textes `fr` et `en`, texte français en `wo`.
- Tests : `AjoutAuCoffre.lecture.tck-2899.test.tsx`.

## Critères d'acceptation

- [x] Interrupteur actif et date vide → la phrase est là.
- [x] Date saisie, ou lue sur la photo → elle disparaît.
- [x] Interrupteur coupé → elle disparaît.
- [x] L'envoi n'est pas bloqué, et part comme avant.

## Hors périmètre

- Préremplir l'ancienne échéance, et l'API.

## Reste à faire

la durée proposée au renouvellement d'un bail, les lignes du devis refusé reprises dans le nouveau, et le moyen de paiement présélectionné à l'encaissement d'un loyer et d'un acompte

## Notes d'implémentation

- Ablations : sans la phrase, le test du champ vide rougit ; sans la condition sur l'interrupteur, celui de l'interrupteur coupé rougit.
