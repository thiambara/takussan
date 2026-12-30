---
id: TCK-4100
title: "La carte d'impact se produit en six parts : son rapport de couverture dépassait la mémoire"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-30
updated: 2026-12-30
depends_on: []
blocks: []
spec_refs:
  features: []
  models: []
tags: [technique, tests, ci]
---

## Contexte

L'API CI de nuit est rouge sur `dev` depuis le 2026-12-28. Les nuits des 29 et 30, la suite passe, puis `bin/build-impact-map.php`
dépasse 8 Go en lisant un `cov.php` de 3,04 Go. La carte de `bin/impacted-tests.php` date du 2026-12-23.

Décision et mesures : [ADR-0063](../../../adr/0063-attestation-de-ci-par-arbre.md), amendement du 2026-12-30.

## Critères d'acceptation

- [x] AC1 — chaque part écrit son propre rapport ; aucun processus ne lit ni n'écrit celui de la suite entière.
- [x] AC2 — la carte réunie ne perd aucune classe de test par rapport à une exécution d'une traite.
- [x] AC3 — une part manquante, vide, ou d'un autre arbre fait échouer la réunion, avant tout push.
- [x] AC4 — `check-ci-attestation.mjs` rougit sur un compte de parts qui diverge et sur un verdict non lu (ablations).
- [x] AC5 — le bloc entier est vert en CI, lancé à la demande sur la branche (run 52776340286).
