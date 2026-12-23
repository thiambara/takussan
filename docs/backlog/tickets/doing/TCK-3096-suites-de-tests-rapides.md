---
id: TCK-3096
title: "Suites de tests rapides : base clonée, une seule exécution partagée en CI, jsdom seulement où il sert"
status: doing
phase: P2
family: technique
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-2950, TCK-2951]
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

- [ ] AC1 — l'API joue sa suite une seule fois par arbre, partagée entre runners ; les deux checks requis gardent leur nom.
- [ ] AC2 — le cliquet de couverture rend le même dénominateur qu'avant, et un total à moins de 0,2 point.
- [ ] AC3 — aucun test perdu : le compte de la CI, avant et après, est le même aux tests ajoutés près, des deux côtés.
- [ ] AC4 — `check-ci-attestation.mjs` rougit sur une part manquante, un verdict qui ne lit pas la suite, une option
      `--coverage…` rendue à la commande (ablations).
- [ ] AC5 — durées de CI avant et après, relevées sur la PR.
