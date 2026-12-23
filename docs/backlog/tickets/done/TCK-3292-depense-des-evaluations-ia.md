---
id: TCK-3292
title: "Le coût d'une évaluation compte toutes les réponses payées, et l'onglet Coûts montre cette dépense à part"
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

Le super-admin voit ce que coûtent vraiment ses évaluations, réponses inexploitables comprises, et n'a plus de dépense absente de l'onglet Coûts.

## Contexte

Réf : **P274.09** du fichier de pistes. Une réponse coupée était payée et journalisée, mais absente du rapport. Et aucune évaluation n'apparaissait dans l'onglet Coûts.

## Décision du porteur (déléguée)

> le coût d'une évaluation compte toutes les réponses payées, y compris coupées, filtrées ou inexploitables : le rapport de chaque usage et `total_cost_usd` égalent la somme de ses appels au journal ; l'API du tableau de bord rend à part la dépense des évaluations sur la période (coût et nombre d'appels), et l'onglet Coûts la montre en une ligne sous la table par jour, seulement s'il y en a eu, même quand aucun autre appel n'a eu lieu ; elle n'entre ni dans les lignes par jour, ni dans le total, ni dans la part du plafond ; les évaluations restent hors des plafonds, comme aujourd'hui, et le commentaire d'`AiBudget` dit qu'elles se lancent à la main ; texte, en `fr` : « Évaluations sur la période : {montant}, hors total et hors plafond. », en `en` : « Evaluations over the period: {montant}, not counted in the total or the ceiling. », et le texte français en `wo` ; tests : un cas coupé → son coût est dans le rapport et dans le total, période avec évaluations → dépense rendue à part et total des jours inchangé ; reste : un plafond propre aux évaluations

## Reste à faire

> un plafond propre aux évaluations

Gardé par le porteur, non implémenté ici.

## Contraintes strictes (métier)

- Les évaluations restent hors des plafonds, des jours et du total.
- Les montants restent des chaînes décimales, sommées sans `float`.

## Delta à produire

- [x] `AiUnavailable` porte `costUsd` ; `AiGateway::run` y met la somme des réponses payées ; `EvaluationRunner` l'ajoute au rapport.
- [x] `GET admin/ai/dashboard` rend `evaluations: {cost_usd, calls}` sur la période, hors refus.
- [x] Une ligne sous la table par jour, seulement s'il y a eu des évaluations.
- [x] Le commentaire d'`AiBudget` dit qu'elles se lancent à la main.

## Critères d'acceptation

- [x] AC1 — Un cas coupé et un cas réussi → le rapport et `total_cost_usd` égalent la somme du journal.
- [x] AC2 — Une période avec évaluations → dépense à part, total des jours et dépense du jour inchangés.
- [x] AC3 — Aucune autre dépense sur la période → la ligne se lit quand même ; aucune évaluation → pas de ligne.

## Hors périmètre

- `embed()` et `transcribe()` : aucune évaluation n'y passe.

## Notes d'implémentation

- `AgentFinDEssai` rejoue une réponse coupée : le faux du SDK rend toujours `Stop`.
- Un appel refusé n'est pas parti : il ne compte pas dans `calls`.
- Ablation : sans l'ajout de `costUsd`, le test du rapport rougit ; sans la ligne, celui du front ; le test du tableau de bord était rouge avant le correctif.
