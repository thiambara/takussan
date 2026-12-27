---
id: TCK-3222
title: "La méthode de l'indice dit quelles annonces manquent au calcul"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#138-marketindexsnapshot-"
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-266--indice-des-prix-demandés"
tags: [front, i18n, indice, pistes, adr-0141]
---

## Objectif utilisateur

Savoir, en lisant la méthode, quelles annonces entrent dans un chiffre et lesquelles n'y entrent pas.

## Contexte

Réf : **P266.04** du fichier de pistes.

La page promettait « toutes les annonces en ligne » des 90 jours. Le calcul en écarte plusieurs, limite acceptée par
l'ADR-0141 § 3 et écrite dans le seul code.

## Décision du porteur (déléguée)

> la page de méthode dit ce que le calcul retient et ce qu'il manque, sans changer le calcul ni la version de la méthode ; dans `priceIndex.method.points.listings.body`, la première phrase devient, en `fr` : « Les annonces en ligne à un moment quelconque des 90 jours qui précèdent la fin du mois, à leur dernier prix de la fenêtre. Une annonce louée ou vendue pendant ces 90 jours compte encore. En revanche, une annonce qui, au moment du calcul, est dépubliée, archivée, supprimée, retirée par la modération, republiée depuis la fin du mois ou dont l'agence est suspendue ne compte pas, même si elle a été en ligne pendant ces 90 jours. », et en `en` : « Listings online at any time during the 90 days before the end of the month, at their last price within that window. A listing rented or sold during those 90 days still counts. However, a listing that, when the index is computed, is unpublished, archived, deleted, removed by moderation, republished since the end of the month or held by a suspended agency does not count, even if it was online during those 90 days. » ; les phrases suivantes ne changent pas ; le `wo` n'est pas touché

## Contraintes strictes (métier)

- Ni le calcul ni la version de la méthode ne changent.

## Delta à produire

- [x] `priceIndex.method.points.listings.body` : première phrase, en `fr` et `en`.
- [x] Test dans `surface-de-l-indice.test.tsx`.

## Critères d'acceptation

- [x] AC1 — La page dit ce qui compte encore (louée, vendue) et ce qui ne compte pas, en `fr` et `en`.
- [x] AC2 — « Toutes les annonces en ligne » n'y figure plus.

## Hors périmètre

- Le texte `wo`.

## Notes d'implémentation

- L'apostrophe est typographique, comme dans tout le fichier de messages.
- La dernière phrase du paragraphe, sur le contrat changé, vient de TCK-3218.
