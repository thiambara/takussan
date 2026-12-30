---
id: TCK-3217
title: "Les liens des messages et de la question partent masqués chez le fournisseur d'IA"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3165, TCK-3215]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0131-le-copilote-du-fil-propose-au-personnel-et-n-envoie-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-261--copilote-du-fil-et-services-dia"
tags: [back, messagerie, copilote, ia, donnees-personnelles, pistes, adr-0131]
---

## Objectif utilisateur

Un lien d'accès collé dans une conversation n'arrive pas chez le fournisseur d'IA.

## Contexte

Réf : **P261.11** du fichier de pistes, dont TCK-3165 a livré les quatre autres points.

## Décision du porteur

> le reste de TCK-3165 : les liens des messages et de la question sont masqués avant l'envoi au fournisseur, comme les numéros et les adresses, ce que le prompt dit déjà ; test : une adresse web avec jeton n'arrive pas au modèle (ADR-0131, amendement du 2026-12-23)

## Contraintes strictes (métier)

- Le lien entier part, jeton compris. Dans le doute, masquer.
- Échouer fermé : une erreur de lecture lève, elle ne rend jamais le texte brut.
- Un prompt publié ne se réécrit pas : une version neuve.

## Delta à produire

- [x] `App\Support\LinkMasker`, appelé par `LectureDuFilPourIa::masquer()` avant les numéros et les adresses.
- [x] `fil.brouillon/v2.md` : la marque `[LIEN]` ne se recopie pas dans une réponse.
- [x] Tests : `LinkMaskerTest`, `LectureDuFilPourIaTest`, `CopiloteBrouillonQuestionTest`.

## Critères d'acceptation

- [x] AC1 — Un lien avec jeton, avec ou sans `https://`, dans un message ou dans la question : `[LIEN]` dans l'entrée.
- [x] AC2 — Une adresse électronique, une date, un prix et un domaine seul ne sont pas pris pour un lien.

## Hors périmètre

- Les autres usages du socle IA : la décision ne vise que le fil.

## Notes d'implémentation

- Hypothèse : un domaine seul (`exemple.test`) reste lisible, il ne porte pas de jeton.
- Par excès, « demain.Eau/gaz », sans espace après le point, est masqué.
- Le brouillon est la seule sortie qui part à un client : sans v2, le modèle pouvait y recopier `[LIEN]`. Les prompts de
  la question et des promesses ne changent pas, leur sortie n'étant lue que par l'agent.
- La photo d'un bien partagé (`main_photo_url`) part masquée aussi ; le modèle ne lisait que son adresse.
- Ablation : sans `LinkMasker` dans `masquer()`, les deux tests de l'entrée rougissent (relevé avant le correctif).
