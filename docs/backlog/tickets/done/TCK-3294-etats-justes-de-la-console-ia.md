---
id: TCK-3294
title: "La console IA ne dit plus « Actif », « repli » ou « sans clé » quand c'est faux, et refuse d'évaluer un fournisseur hors de son rôle"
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

Le super-admin lit l'état réel de chaque rôle et de chaque usage, et ne paie pas une évaluation dont le modèle ne pourrait pas être affecté.

## Contexte

Réf : **P274.10** du fichier de pistes. Cinq affirmations fausses, relevées dans Rôles, Usages, le bandeau du jour et l'évaluation d'un candidat.

## Décision du porteur (déléguée)

> cinq corrections : (1) la chaîne d'embeddings n'est pas bornée, mais Rôles et le dialogue de la chaîne ne promettent plus de repli pour ce rôle et disent, en `fr` : « Seul le premier modèle sert : les suivants ne sont pas appelés. », en `en` : « Only the first model is used: the others are never called. » ; (2) l'évaluation d'un candidat applique `servesRole` et répond 422 `ai.provider_role_mismatch` avant toute création ; (3) un usage actif dont la dépense du jour atteint son propre plafond s'affiche « Plafond atteint » (`en` : « Ceiling reached »), par une comparaison exacte des montants ; (4) un usage actif dont la chaîne est vide s'affiche « Aucun modèle », libellé qui existe déjà dans Rôles ; ordre des états : coupé, aucun modèle, échoue, plafond atteint, actif, au bureau comme au téléphone ; (5) Rôles reprend le libellé de la raison que Fournisseurs affiche déjà, et le bandeau et Usages ne disent « sans clé » que si la clé manque, sinon « fournisseur non prêt » (`en` : « provider not ready ») ; textes neufs en français dans `wo` ; un cas de test par correction ; reste : le plafond de jetons dans le score retenu, et la part du plafond d'un jour passé

## Reste à faire

> le plafond de jetons dans le score retenu, et la part du plafond d'un jour passé

Gardé par le porteur, non implémenté ici.

## Contraintes strictes (métier)

- La chaîne de la représentation sémantique n'est pas bornée : l'écran dit seulement que les suivants ne servent pas.
- Ordre des états : coupé, aucun modèle, échoue, plafond atteint, actif, au bureau comme au téléphone.
- Les montants se comparent en chaînes décimales, jamais par `Number`.

## Delta à produire

- [x] Rôles et le dialogue de la chaîne ne promettent plus de repli pour `embedding`.
- [x] `AiEvaluationController::store` applique `servesRole` : 422 `ai.provider_role_mismatch` avant toute création.
- [x] `etatDeLUsage()` : « Plafond atteint » et « Aucun modèle ».
- [x] `useEtatDuFournisseur()` : Rôles reprend la raison de Fournisseurs ; le bandeau et Usages ne disent « sans clé » que si la clé manque.

## Critères d'acceptation

- [x] AC1 — Trois maillons d'embeddings → aucun « repli », la phrase se lit aux deux endroits.
- [x] AC2 — Voyage AI évalué pour `extraction` → 422, aucune évaluation créée.
- [x] AC3 — Dépense égale au plafond → « Plafond atteint » ; juste en dessous → non.
- [x] AC4 — Chaîne vide → « Aucun modèle » ; usage coupé → « Coupé », quoi qu'il arrive.
- [x] AC5 — Clé posée, déclaration absente → « Refus de l'entraînement non déclaré » dans Rôles, « non prêt » au bandeau et dans Usages.

## Hors périmètre

- Le plafond global : « Plafond atteint » ne lit que celui de l'usage.
- L'alerte de Rôles compte encore les maillons suivants de `embedding`, que le Radar ne joue pas.

## Notes d'implémentation

- Un premier essai du test d'évaluation rougissait pour une autre raison (la déclaration d'entraînement manquait, refusée à la validation) : c'est l'ablation qui prouve le test.
- Sans `servesRole`, le refus vient désormais de la nature du modèle (P274.08), avec un autre code.
- Un fournisseur qui n'est plus déclaré s'affiche « Fournisseur non prêt » : aucune raison n'est connue.
- Ablation : chaque correction retirée fait rougir son test (un à l'API, cinq au front).
