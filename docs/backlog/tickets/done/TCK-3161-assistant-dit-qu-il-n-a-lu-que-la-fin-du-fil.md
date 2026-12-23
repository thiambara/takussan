---
id: TCK-3161
title: "Sur un fil long, l'assistant dit qu'il n'a lu que la fin"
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
tags: [back, front, messagerie, copilote, ia, pistes, adr-0131]
---

## Objectif utilisateur

L'agent qui lit un résumé ou une réponse sait quand l'assistant n'a pas lu tout le fil.

## Contexte

Réf : **P261.06** du fichier de pistes.

Un résumé lit 200 messages au plus, une question 300. Les plus anciens sont retirés, et ni le modèle ni l'écran ne
l'apprennent : à une question dont la réponse est au début du fil, le modèle répond « La conversation ne le dit pas. ».

## Décision du porteur (déléguée)

> quand un fil dépasse ce que l'assistant lit, il le dit : (écran) sous le résumé et sous la réponse de « Demander au fil », et seulement si des messages plus anciens ont été laissés de côté, une ligne discrète « L'assistant n'a lu que les {n} derniers messages. » (« The assistant only read the last {n} messages. ») ; (modèle) l'entrée du résumé et celle de la question disent que des messages plus anciens ne sont pas fournis, et une version neuve du prompt de la question fait alors répondre que les messages lus ne le disent pas, et non que la conversation ne le dit pas ; (enregistrement) la proposition garde, dans son JSON et sans migration, le nombre de messages lus et le premier message réellement lu, à côté de `depuis_message_id`, qui reste la fenêtre demandée ; les plafonds de 300, 200 et 50 messages ne changent pas et rien ne s'ajoute au brouillon ; reste : une borne en caractères de l'entrée, et la relecture des promesses du début d'une fenêtre de plus de 200 messages

## Contraintes strictes (métier)

- `depuis_message_id` reste la fenêtre demandée : l'écran et l'idempotence s'y fient.
- Un message d'un participant ne peut pas faire croire à une coupe : la phrase est hors des blocs de contenu externe.

## Delta à produire

- [x] `LectureDuFilPourIa::lire()` rend le nombre de messages lus, le premier d'entre eux, et s'il en reste de plus anciens.
- [x] L'entrée du résumé et de la question dit la coupe ; prompt `fil.question` v2.
- [x] La proposition garde `messages_lus`, `premier_message_lu_id` et `plus_anciens_non_lus`.
- [x] La ligne à l'écran, sous le résumé et sous la réponse.
- [x] Tests : `CopiloteBrouillonQuestionTest`, `CopiloteResumeTest`, `DemanderAuFil.test.tsx`, `CeQueVousAvezManque.test.tsx`.

## Critères d'acceptation

- [x] AC1 — 301 messages : l'entrée de la question et la proposition portent la coupe ; à 300, ni l'une ni l'autre.
- [x] AC2 — Fenêtre de 203 messages : le résumé porte la coupe, garde sa fenêtre et ne se paie pas deux fois.
- [x] AC3 — La ligne ne s'affiche que si des messages plus anciens ont été laissés de côté.
- [x] AC4 — Rien ne change au brouillon.

## Reste à faire

> une borne en caractères de l'entrée, et la relecture des promesses du début d'une fenêtre de plus de 200 messages

## Hors périmètre

- Les plafonds de lecture.

## Notes d'implémentation

- `plus_anciens_non_lus` s'ajoute aux deux valeurs décidées : pour une question, elles ne suffisent pas à savoir qu'il y
  avait une coupe.
- La clé `wo` porte le texte français (wolof en pause).
- Aucun jeu d'évaluation `fil.*` n'existe : la v2 du prompt n'a été jugée par aucun vrai modèle.
- Ablation : sans la phrase dans l'entrée, deux tests de l'API rougissent ; sans la ligne à l'écran, trois du front.
