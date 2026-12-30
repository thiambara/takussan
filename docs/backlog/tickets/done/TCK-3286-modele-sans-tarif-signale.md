---
id: TCK-3286
title: "Un modèle réglé dans la console et sans tarif se signale, sur le rôle, l'usage et au tableau de bord"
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
    - "docs/models-spec.md#116-aimodel-"
  adr:
    - "docs/adr/0085-un-modele-se-regle-dans-la-console-un-fournisseur-dans-le-deploiement.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-274--console-ia-du-super-admin--réglage-évaluation-et-coût-face-à-ce-que-joue-la-passerelle"
tags: [back, front, ia, super-admin, pistes]
---

## Objectif utilisateur

Quand un déploiement retire un tarif, le super-admin voit que les appels de ce modèle coûtent zéro au plafond, au lieu de croire la dépense tenue.

## Contexte

Réf : **P274.06** du fichier de pistes. La chaîne en base continue d'appeler un modèle sorti de la configuration ; son coût est nul, et aucun écran ne le disait.

## Décision du porteur

> la console signale un modèle réglé ou forcé qui n'a pas de tarif : marque sur le rôle ou l'usage, et compte à part au tableau de bord, sans le mêler aux refus du fournisseur ; la passerelle continue de l'appeler, pour ne pas couper un usage qui répond ; texte, en `fr` : « Modèle sans tarif : son coût n'est pas compté dans le plafond. », en `en` : « Model without a price: its cost is not counted in the cap. », et le texte français en `wo` ; tests : maillon sans tarif → signalé au rôle, à l'usage et au tableau de bord, `provider_rejections` inchangé ; spec : ADR-0085, amendée par la session

## Contraintes strictes (métier)

- La passerelle continue d'appeler ce modèle : couper un usage qui répond n'est pas demandé.
- `provider_rejections` ne change pas : le fournisseur n'y est pour rien.

## Delta à produire

- [x] `AiModelCatalogue::unpricedIn()` : les modèles sans tarif de plusieurs chaînes, en une requête.
- [x] `GET admin/ai/roles` et `usages` rendent `unpriced`.
- [x] `GET admin/ai/dashboard` rend `unpriced_calls` par jour et par usage.
- [x] La phrase s'affiche sous l'état du rôle et de l'usage, et au tableau de bord, avec une colonne « Sans tarif ».

## Critères d'acceptation

- [x] AC1 — Maillon sans tarif → signalé au rôle, à l'usage et au tableau de bord.
- [x] AC2 — Le modèle est toujours appelé.
- [x] AC3 — `provider_rejections` inchangé.
- [x] AC4 — Un modèle retiré, mais tarifé, n'est pas signalé.

## Hors périmètre

- Refuser le maillon à l'appel.

## Notes d'implémentation

- L'en-tête de colonne « Sans tarif » (« No price ») n'est pas dans la décision mot pour mot : elle demande de compter à part.
- L'avertissement `model_unpriced` du journal devient une constante de la passerelle, comme ses deux voisins.
- Ablation : sans la marque ni la phrase, deux tests du front rougissent ; les trois tests d'API étaient rouges avant le correctif.
