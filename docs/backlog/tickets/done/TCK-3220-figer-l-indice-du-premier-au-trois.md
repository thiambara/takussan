---
id: TCK-3220
title: "L'indice des prix se fige du 1ᵉʳ au 3, et un rattrapage tardif demande une option explicite"
status: done
phase: P2
family: bug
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
tags: [back, planificateur, indice, pistes, adr-0141]
---

## Objectif utilisateur

Un mois de l'indice se fige même si le planificateur était arrêté le 1ᵉʳ, et jamais sur un échantillon qui n'est plus le sien sans qu'on l'ait voulu.

## Contexte

Réf : **P266.03** du fichier de pistes.

La commande passait une seule fois, le 1ᵉʳ à 02:30, et ne figeait que le mois précédent : un passage manqué ne se rattrapait
pas. À la main, un rattrapage tardif figeait sans avertir un échantillon reconstitué de l'état du jour, donc amputé.

## Décision du porteur

> la commande est planifiée du 1ᵉʳ au 3 du mois à 02:30, heure de Dakar, sans effet sur un mois déjà figé ; au-delà du 3, `--period` avertit que l'échantillon est reconstitué de l'état du jour et ne fige qu'avec une option explicite ; `PlanificationTest` suit ; tests : passage du 1ᵉʳ manqué → le mois est figé le 2 ; `--period` le 12 sans l'option → rien d'écrit (ADR-0141, amendement du 2026-12-23) ; `docs/models-spec.md` est mis à jour par la session après livraison, rien à y faire

## Contraintes strictes (métier)

- Un mois déjà figé reste intact, à toute date.
- Un instantané ne se réécrit jamais : le refus vient avant l'écriture.

## Delta à produire

- [x] `routes/console.php` : `30 2 1-3 * *`, heure de Dakar.
- [x] `SnapshotMarketIndex` : option `--late`, avertissement et refus au-delà du 3.
- [x] `IndiceDesPrix::estTardif()` et `estFige()`.
- [x] Tests dans `IndiceDesPrixTest` ; table de `PlanificationTest`.

## Critères d'acceptation

- [x] AC1 — Passage du 1ᵉʳ manqué → le mois est figé par celui du 2 ou du 3.
- [x] AC2 — Après le 3, sans `--late` → avertissement, sortie 2, rien d'écrit, avec ou sans `--period`.
- [x] AC3 — Avec `--late` → le mois est figé, avec l'avertissement.
- [x] AC4 — Mois déjà figé → sortie 0, sans avertissement.

## Hors périmètre

- Alerter quand aucun des trois passages n'a abouti.
- `docs/models-spec.md` § 138, mis à jour par la session après livraison.

## Notes d'implémentation

- La borne est minuit, heure de Dakar, à la fin du 3.
- Le refus vaut aussi sans `--period` : la tâche relancée le 12 depuis la console du planificateur sort en échec au lieu de figer un échantillon amputé.
- Un mois sans aucune case n'est pas figé : il se recalcule aux trois passages, puis se refuse.
- Trois ablations rougissent : borne à 2, borne à 4, avertissement sur un mois déjà figé.
