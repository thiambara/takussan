---
id: TCK-3276
title: "Un usage coupé ne se juge pas : l'évaluation d'un modèle le saute, le nomme, et ne bloque plus l'affectation"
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

Après un incident, on coupe un usage puis on cherche un remplaçant : évaluer ce remplaçant ne le condamne plus, et la console dit qu'il faut rétablir l'usage.

## Contexte

Réf : **P274.01** du fichier de pistes. La passerelle refusait chaque cas d'un usage coupé ; l'évaluation avalait ce refus et le comptait comme un appel échoué, d'où un verdict « sous la référence » qui bloquait l'affectation.

## Décision du porteur

> un refus de la passerelle ne devient jamais un verdict : l'évaluation d'un candidat saute les usages coupés du rôle, les nomme dans son résultat et juge les autres ; si tous les usages du rôle sont coupés, elle est refusée avant tout appel (422 `ai.evaluation_usage_disabled`) ; l'évaluation complète marque un usage coupé « non évalué », jamais « sous la référence » ; message, en `fr` : « Cet usage est coupé : rétablissez-le pour évaluer un modèle. », en `en` : « This usage is turned off: turn it back on to evaluate a model. », et le texte français en `wo` ; tests : usage coupé → 422 et aucune évaluation enregistrée, un usage coupé sur deux → verdict sur l'autre, affectation du modèle permise ensuite ; spec : ADR-0076, amendée par la session

## Contraintes strictes (métier)

- Un refus de la passerelle ne devient jamais un verdict.
- Rien ne part chez un fournisseur pour un usage coupé.

## Delta à produire

- [x] `EvaluationInterrupted` : levée par `EvaluationRunner::run()` quand l'usage est coupé, avant ou pendant, ou quand la passerelle refuse un cas.
- [x] `report.not_evaluated` nomme les usages sans score, avec leur code.
- [x] `POST admin/ai/evaluations` : 422 `ai.evaluation_usage_disabled` si tous les usages du rôle sont coupés.
- [x] `ai:eval --all` nomme un usage coupé sans échouer.
- [x] Le dialogue de la chaîne nomme les usages non évalués ; l'évaluation complète les montre « Non évalué ».

## Critères d'acceptation

- [x] AC1 — Tous les usages du rôle coupés → 422, aucune évaluation enregistrée, aucun appel ; l'affectation du modèle reste permise.
- [x] AC2 — Un usage coupé sur deux → le verdict porte sur l'autre, et le coupé est nommé.
- [x] AC3 — Un usage coupé pendant l'évaluation → aucun verdict.
- [x] AC4 — L'évaluation complète rend l'usage coupé « non évalué », `below_baseline` faux.

## Hors périmètre

- Une erreur du fournisseur pendant l'évaluation complète : P274.02.

## Notes d'implémentation

- Les phrases « Non évalué, car coupé : … » et « Non évalué : … » ne sont pas dans la décision du porteur : elles portent son « les nomme dans son résultat ».
- Un candidat dont tous les usages sont coupés après le lancement finit `failed` avec le même code : `latestFor` ne lit que les évaluations terminées, il ne condamne donc rien.
- Ablation : sans le contrôle de la coupure ni la levée sur refus, quatre tests PHP rougissent ; sans la lecture de `not_evaluated`, deux tests du front.
