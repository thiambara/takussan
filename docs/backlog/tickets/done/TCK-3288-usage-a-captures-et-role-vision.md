---
id: TCK-3288
title: "La console montre qu'un usage à captures joue aussi le rôle Vision, et le dit quand ce rôle ne peut pas marcher"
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

Quand le rôle Vision n'a aucun fournisseur prêt, le super-admin voit que l'extraction du Radar et la lecture des accords échouent sur les captures, au lieu d'un écran au vert.

## Contexte

Réf : **P274.07** du fichier de pistes. Avec une pièce jointe, `AiGateway::roleFor()` joue `vision` pour les usages `AttachmentsUseVision`. L'API ne rendait que le rôle déclaré : l'alerte ne pouvait pas s'allumer.

## Décision du porteur

> l'API rend, pour chaque usage, tous les rôles qu'il peut jouer (`vision` compris pour l'extraction et la lecture des accords), et la console les montre ; quand `vision` n'a aucun fournisseur prêt, ces usages sont signalés et le point de l'onglet s'allume, avec une phrase qui dit la panne partielle : en `fr` : « Le texte passe, mais toute capture d'écran échoue : le rôle Vision n'a aucun fournisseur prêt. », en `en` : « Text works, but every screenshot fails: the Vision role has no provider ready. », et le texte français en `wo` ; tests : `vision` sans clé → usages à captures signalés, les autres non

## Contraintes strictes (métier)

- La panne partielle ne se dit pas « échoue à chaque appel » : le texte passe.
- Un usage sans captures n'est jamais signalé pour Vision.

## Delta à produire

- [x] `GET admin/ai/usages` rend `played_roles` : chaque rôle joué et sa chaîne, forçage compris.
- [x] `usagesSansVision()` ; `rolesEnIncoherence()` lit tous les rôles joués.
- [x] Le bandeau, le point de l'onglet Rôles, la ligne du rôle et celle de l'usage portent l'alerte ; la colonne Rôle montre les deux rôles.

## Critères d'acceptation

- [x] AC1 — `vision` sans fournisseur prêt → les usages à captures sont signalés, les autres non.
- [x] AC2 — Le point de l'onglet Rôles s'allume.
- [x] AC3 — Un modèle forcé l'emporte sur les deux rôles.

## Hors périmètre

- Le tableau des rôles servis de l'onglet Fournisseurs.

## Notes d'implémentation

- Un rôle Vision sans aucun modèle compte comme sans fournisseur prêt : la capture échouerait pareil.
- L'usage garde « Actif », puisque son texte passe ; la phrase s'écrit dessous.
- Ablation : sans `usagesSansVision` ni la lecture des rôles joués, deux tests du front rougissent ; le test d'API était rouge avant le correctif.
