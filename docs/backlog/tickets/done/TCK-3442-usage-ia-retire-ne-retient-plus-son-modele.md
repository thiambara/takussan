---
id: TCK-3442
title: "Un usage IA sorti du registre n'empêche plus de retirer le modèle qu'il forçait"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2448]
blocks: []
spec_refs:
  features:
    - "docs/features.md#211-socle-ia"
  models:
    - "docs/models-spec.md#socle-ia--le-catalogue-des-modèles-et-les-vecteurs--tck-2448-tck-2423-adr-0085-adr-0086-adr-0076"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-292--réglages-gardés-en-base-face-à-une-entrée-de-configuration-ou-de-code-retirée-ou-renommée"
tags: [back, ia, console, pistes]
---

## Objectif utilisateur

L'opérateur retire du catalogue un modèle que plus rien n'emploie.

## Contexte

Réf : **P292.03** du fichier de pistes. `AiModelCatalogue::usesOf()` comptait toutes les lignes d'`ai_usage_settings`. Celle d'un usage retiré du code rendait 409 `ai.model_in_use`, et aucun écran ne pouvait la corriger : l'usage est absent de la liste, son `PATCH` rend 404.

## Contraintes strictes (métier)

- Le registre est le catalogue fermé des usages (ADR-0076 § 4).
- Un modèle qu'un usage du registre force reste refusé au retrait (ADR-0085).

## Delta à produire

- [x] `usesOf()` ne compte que les usages du registre.
- [x] Test dans `AdminAiModelsTest` ; les deux tests qui forçaient `essai.usage`, clé hors registre, visent `essai.extraction`.

## Critères d'acceptation

- [x] AC1 — Modèle forcé par un usage hors registre : le retrait rend 200, la ligne de l'usage reste en base.
- [x] AC2 — Modèle forcé par un usage du registre : 409, et l'usage est nommé.

## Hors périmètre

- La suppression des lignes d'usages retirés.

## Notes d'implémentation

- Ablations : sans le filtre, 1 rouge (409) ; en ne comptant aucun usage, 2 rouges.
