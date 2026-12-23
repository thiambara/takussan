---
id: TCK-3153
title: "Une réponse vide de l'assistant se lit comme un échec, et se redemande"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0131-le-copilote-du-fil-propose-au-personnel-et-n-envoie-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-261--copilote-du-fil-et-services-dia"
tags: [back, messagerie, copilote, ia, pistes, adr-0131]
---

## Objectif utilisateur

L'agent à qui l'assistant n'a rien rendu l'apprend, et peut redemander.

## Contexte

Réf : **P261.05** du fichier de pistes.

Un brouillon fait d'espaces, une réponse vide et un résumé dont tous les points ont été écartés se lisent `prete`.
L'ADR-0131 § 4 range une réponse invalide sous `copilote.echec`.

## Contraintes strictes (métier)

- L'appel reste journalisé tel qu'il a eu lieu : il a été payé.
- Une liste de promesses vide reste ordinaire.

## Delta à produire

- [x] `EtatDuCopilote` lit `echec` quand la dernière proposition du jour est vide, `aucun` les jours suivants.
- [x] Un résumé vide ne compte plus comme prêt pour sa fenêtre.
- [x] Tests dans `CopiloteBrouillonQuestionTest` et `CopiloteResumeTest`.

## Critères d'acceptation

- [x] AC1 — Brouillon, réponse et résumé vides se lisent `echec`, code `copilote.echec`.
- [x] AC2 — Le lendemain, l'état est `aucun`.
- [x] AC3 — Une nouvelle demande refait un appel, sur la même fenêtre pour un résumé.

## Hors périmètre

- Rejouer seul l'appel au modèle.

## Notes d'implémentation

- L'échec se dérive de la proposition enregistrée, sans réécrire `ai_calls`.
- Si le modèle rend encore un résumé vide, chaque nouvelle ouverture du fil refait un appel payé, dans la limite des
  plafonds du jour.
- Ablation : sans la lecture du vide, les deux tests rougissent ; sans le filtre de la fenêtre, celui du résumé.
