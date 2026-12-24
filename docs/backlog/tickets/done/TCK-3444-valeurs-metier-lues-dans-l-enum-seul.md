---
id: TCK-3444
title: "Une liste de valeurs métier enregistrée ne masque plus les valeurs du code"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-1055, TCK-1056, TCK-1057]
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-administration-plateforme-super-admin"
  models:
    - "docs/models-spec.md#30-setting-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-292--réglages-gardés-en-base-face-à-une-entrée-de-configuration-ou-de-code-retirée-ou-renommée"
tags: [back, console, enums, pistes]
---

## Objectif utilisateur

La page « Valeurs métier » de la console montre les valeurs que les formulaires proposent et que l'API accepte.

## Contexte

Réf : **P292.07** du fichier de pistes. La console n'édite plus ces listes (P66.01 à P66.03), mais `BusinessEnumService` lisait encore d'abord la ligne `enum.<clé>.values`. Une ligne d'avant masquait l'enum, et aucune route ne pouvait la corriger.

## Contraintes strictes (métier)

- L'enum PHP porte les valeurs (ADR-0007).
- La forme de la réponse ne change pas.
- Aucune ligne de `settings` n'est supprimée ni réécrite.

## Delta à produire

- [x] `BusinessEnumService` sert les cas de l'enum et ne lit plus `settings`.
- [x] Retrait du paramètre `activeOnly`, sans effet quand toutes les valeurs sont actives.
- [x] Test dans `BusinessEnumTest`.

## Critères d'acceptation

- [x] AC1 — Ligne enregistrée à trois valeurs, dont une désactivée et une inventée : la lecture publique et la console rendent tous les cas de l'enum, dans son ordre.
- [x] AC2 — La ligne reste en base.

## Hors périmètre

- La suppression des lignes restantes : une réécriture de données, non confiée.
- `docs/models-spec.md` § 30 dit ces clés « écrites par `BusinessEnumService` », faux depuis TCK-1055 à TCK-1057 : à corriger par `/sync-specs`, ces clés n'étant désormais ni écrites ni lues.

## Notes d'implémentation

- Ablation : avec l'ancienne lecture, le test neuf rougit sur la lecture publique.
