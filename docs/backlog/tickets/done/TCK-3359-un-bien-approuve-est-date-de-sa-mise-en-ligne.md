---
id: TCK-3359
title: "Un bien approuvé est daté de sa première mise en ligne, et l'alerte suivante le cite"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#modération-tck-597"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-279---publié---en-ligne---ce-que-disent-les-gestes-dun-bien-que-la-modération-ou-la-vérification-retient"
tags: [back, biens, moderation, alertes, pistes]
---

## Objectif utilisateur

Une personne abonnée à une recherche est prévenue d'un bien approuvé après la dernière alerte.

## Contexte

Réf : **P279.05** du fichier de pistes, `validé`. Critère accordé : V7 (date de publication à l'approbation). La règle est écrite dans ADR-0050, amendement du 2026-12-23. `publish` date l'envoi en file, et la fenêtre d'une alerte se lit sur cette date.

## Décision du porteur

> l'approbation écrit `published_at = now()` quand le bien devient public, était déjà daté et n'a jamais quitté le public (`left_public_at` nul) ; sinon elle ne touche pas la date, si bien qu'un bien retouché puis réapprouvé ne rajeunit pas et ne repart pas en alerte ; aucune migration ; effets acceptés : `ranked_at` suit, et le rapport des annonces publiées comme l'indice des prix comptent le bien depuis sa vraie mise en ligne ; tests : envoi en file, alerte, approbation → l'alerte suivante cite le bien ; en file, refusé, resoumis, approuvé → daté de l'approbation ; déjà public, retouché, réapprouvé → date inchangée et aucune alerte ; spec : ADR-0050, amendée par la session

## Contrat de données

`properties.published_at` et `left_public_at`, sans migration. `ranked_at` suit `published_at` (`Property::booted()`).

## Delta à produire

- [x] `PropertyModerationService::approve()` écrit `published_at = now()` quand le statut est la seule condition de mise en ligne qui manque et que `left_public_at` est nul.
- [x] `PropertyRewriteModeration` : la retouche d'une colonne affichée date aussi la sortie du public.
- [x] Tests : alerte, premier passage avec refus et resoumission, retouche réapprouvée.

## Critères d'acceptation

- [x] AC1 — Envoi en file, alerte, approbation : l'alerte suivante cite le bien.
- [x] AC2 — En file, refusé, resoumis, approuvé : `published_at` et `ranked_at` valent l'instant de l'approbation.
- [x] AC3 — Déjà public, retouché, réapprouvé : date inchangée, donc aucune alerte neuve.

## Hors périmètre

- Les biens approuvés avant la livraison : leur date n'est pas reprise.

## Notes d'implémentation

- **La prémisse de la décision était fausse sur un cas, trouvé par le test** : `left_public_at` restait nul quand la retouche portait sur une colonne du bien (prix, titre). Le statut change dans `updating`, après `saving` où l'état d'avant est lu. Sans la correction, un bien retouché rajeunissait. `models-spec.md` veut cette date posée à toute sortie du public : la correction s'y aligne.
- Un bien sorti par une telle retouche AVANT la livraison, et encore en file, a `left_public_at` nul : sa prochaine approbation le datera du jour, une seule fois. Aucune migration, comme décidé.
- Ablations, chacune remise : date jamais écrite → 2 rouges (date, alerte) ; `left_public_at` ignoré → 1 rouge (retouche).
