---
id: TCK-3224
title: "L'indice dit quand son dernier instantané n'a publié aucun chiffre"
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
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#138-marketindexsnapshot-"
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-266--indice-des-prix-demandés"
tags: [back, front, i18n, indice, pistes, adr-0141]
---

## Objectif utilisateur

Ne pas prendre les prix de juillet pour les derniers en date quand octobre a été figé sans rien publier.

## Contexte

Réf : **P266.06** du fichier de pistes.

La période servie est la plus récente qui a une case servie (TCK-3031) ; rien ne disait que des mois plus récents avaient
été figés sous le seuil.

## Décision du porteur (déléguée)

> la période servie ne change pas ; `GET /api/public/market-index` rend en plus dans `meta` `latest_snapshot_period`, le mois `AAAA-MM` le plus récent qui a été figé, même sans case servie, ou `null`, et rien d'autre de ce mois (ni case, ni compte, ni échantillon) ; quand ce mois est postérieur à `meta.period`, la page de l'indice ajoute, à la suite de la phrase `priceIndex.snapshot`, en `fr` : « Le dernier instantané ({latest}) n'a publié aucun chiffre : cette page garde le dernier mois publié ({period}). », et en `en` : « The latest snapshot ({latest}) published no figures: this page keeps the last published month ({period}). » ; la clé neuve porte le texte français en `wo` ; le bloc des pages de lieu et le brouillon des textes de lieu ne changent pas, ils portent déjà leur mois ; tests : juillet publié et octobre figé sous le seuil → les deux mois sont distingués et la phrase paraît ; dernier mois publié → aucune phrase

## Contraintes strictes (métier)

- La période servie ne change pas.
- Du mois figé sans chiffre, seul le nom sort : ni case, ni compte, ni échantillon.

## Delta à produire

- [x] `PublicMarketIndexController::index()` : `meta.latest_snapshot_period`.
- [x] Page de l'indice : la phrase, à la suite de `priceIndex.snapshot` ; clé `priceIndex.snapshotEmpty` en `fr`, `en`, et `wo` (texte français).
- [x] Tests dans `PublicMarketIndexTest` et `surface-de-l-indice.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Juillet publié, octobre figé sous le seuil → `period` 2026-07, `latest_snapshot_period` 2026-10, rien d'octobre dans le corps, et la phrase paraît.
- [x] AC2 — Dernier mois publié, ou API sans le champ → aucune phrase.
- [x] AC3 — Rien de figé → `null`.

## Hors périmètre

- Le bloc des pages de lieu et le brouillon des textes de lieu, qui portent déjà leur mois.

## Notes d'implémentation

- Quand rien n'a jamais été publié, la page garde son état vide, sans la phrase : il n'y a pas de « dernier mois publié ».
- Deux ablations rougissent : le champ lu parmi les seules cases servies, la phrase sans comparaison des mois.
