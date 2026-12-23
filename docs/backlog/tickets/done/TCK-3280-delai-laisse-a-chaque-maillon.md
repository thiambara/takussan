---
id: TCK-3280
title: "La console dit le temps que la chaîne laisse à chaque maillon, et l'évaluation joue avec ce délai"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#211-socle-ia"
  models:
    - "docs/models-spec.md#106-aievaluationrun-"
  adr:
    - "docs/adr/0076-le-socle-ia.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-274--console-ia-du-super-admin--réglage-évaluation-et-coût-face-à-ce-que-joue-la-passerelle"
tags: [back, front, ia, super-admin, pistes]
---

## Objectif utilisateur

Avant d'ajouter un modèle de secours, le super-admin voit combien de secondes il reste à chaque modèle, et qu'une réponse lente sera coupée.

## Contexte

Réf : **P274.03** du fichier de pistes. Chaque agent partage le temps de son travail entre les maillons joués : de 60 s seul à 5 s à cinq pour un résumé du Fil. La console n'en disait rien, et l'évaluation d'un candidat jouait avec le délai plein.

## Décision du porteur

> la console affiche, pour chaque maillon, le délai que la chaîne lui laisse, rendu par l'API d'après les vraies classes, et avertit sans bloquer quand il passe sous 10 secondes ; aucune borne neuve sur la longueur ; l'évaluation d'un candidat joue avec le délai qu'il aurait dans la chaîne visée ; texte, en `fr` : « {secondes} s par modèle : une réponse lente sera coupée. », en `en` : « {secondes} s per model: a slow answer will be cut off. », et le texte français en `wo` ; tests : délais de 1 à 5 maillons rendus, avertissement sous 10 s, évaluation au délai de la chaîne ; spec : ADR-0076, amendée par la session

## Contraintes strictes (métier)

- Aucune borne neuve : une chaîne de cinq maillons s'enregistre toujours.
- Le délai vient des vraies classes d'agent, jamais d'une formule recopiée.

## Delta à produire

- [x] `AiLinkTimeouts` : pour un rôle, le délai de un à cinq maillons, celui du plus pressé de ses usages.
- [x] `GET admin/ai/roles` rend `link_timeouts_seconds` par rôle.
- [x] `POST admin/ai/evaluations` accepte `chain_length` ; sans lui, la chaîne en place, candidat en tête.
- [x] Le dialogue affiche le délai de chaque maillon joignable et avertit sous 10 s.

## Critères d'acceptation

- [x] AC1 — Extraction : 60, 25, 13, 7, 5 s de un à cinq maillons ; rédaction : 30, 10, 5, 5, 5 ; vision : 65, 27, 15, 8, 5.
- [x] AC2 — Quatre maillons → « 7 s par modèle : une réponse lente sera coupée. », et « Appliquer » reste actif.
- [x] AC3 — Un candidat évalué pour une chaîne de quatre joue avec le délai de quatre maillons.

## Hors périmètre

- Une borne sur la longueur de la chaîne : écartée par le porteur.
- Un appel lent réel n'a pas été joué.

## Notes d'implémentation

- « Délai : {secondes} s. » au-dessus de 10 s n'est pas dans la décision mot pour mot : elle demande d'afficher le délai de chaque maillon.
- L'extraction rend 60 s et non 65 : le relevé des promesses du Fil partage ce rôle et est plus pressé que le Radar.
- Un maillon dont le fournisseur n'est pas prêt ne prend pas sa part du temps, sauf en transcription où `transcribe()` divise par la chaîne entière.
- `rolesOf()` du registre dit les rôles qu'un usage peut jouer ; P274.07 s'en sert.
- Ablation : sans `chainLength` dans la passerelle, le test de l'évaluation rougit ; sans le seuil ni la longueur envoyée, celui du dialogue.
