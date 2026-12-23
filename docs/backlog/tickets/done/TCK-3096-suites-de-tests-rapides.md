---
id: TCK-3096
title: "Suites de tests rapides : base clonée, une seule exécution partagée en CI, jsdom seulement où il sert"
status: done
phase: P2
family: technique
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features: []
  models: []
tags: [technique, tests, ci, performance]
---

## Contexte

Une PR qui touche l'API attend 39 min son dernier check (`couverture`), 23 min ses tests (`lint-and-test`) ; une PR du
front, 12 min (runs 49877605709 et 50056181773). Le dépôt `pharma-rebuild` vient de diviser ses suites par deux à trois
(base clonée d'un gabarit, Xdebug éteint, requêtes préparées coupées, dictionnaire mis à plat une fois) : reprendre ici
ce qui s'y applique, et ce que le profil de Takussan montre en propre.

## Critères d'acceptation

- [x] AC1 — l'API joue sa suite une seule fois par arbre, partagée entre runners ; les deux checks requis gardent leur nom.
- [x] AC2 — le cliquet de couverture rend le même dénominateur qu'avant, et un total à moins de 0,2 point.
- [x] AC3 — aucun test perdu : le compte de la CI, avant et après, est le même aux tests ajoutés près, des deux côtés.
- [x] AC4 — `check-ci-attestation.mjs` rougit sur une part manquante, un verdict qui ne lit pas la suite, une option
      `--coverage…` rendue à la commande (ablations).
- [x] AC5 — durées de CI avant et après, relevées sur la PR.

## Mesures

Relevées sur la PR #1757 ; le détail, l'écart de couverture expliqué ligne à ligne et les choix sont dans
[ADR-0063](../../../adr/0063-attestation-de-ci-par-arbre.md), amendements du 2026-12-23.

| | Avant | Après |
|---|---|---|
| API : tests jugés / couverture jugée | 23 min / 40 min | 7 min / 8 min |
| Front : verdict, quatre shards | 12 min 35 | 8 min 30 (puis six shards) |
| Un fichier de tests API, en local | 2,6 s | 0,5 s |
| `tests/Feature/Payments` (161 tests), en local | 33,7 s | 19,4 s |

Écartés, mesurés : `WithCachedConfig` (3 ms, rend muets deux tests), Vitest sans isolation (39 fichiers rouges sur 80),
`threads` et `vmThreads`, opcache en ligne de commande, `NODE_COMPILE_CACHE`.
