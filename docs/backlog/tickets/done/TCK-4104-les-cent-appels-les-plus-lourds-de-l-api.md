---
id: TCK-4104
title: "Les cent appels les plus lourds de l'API répondent jusqu'à quarante fois plus vite"
status: done
phase: P2
family: full
estimate: L
wave: null
created: 2027-01-02
updated: 2027-01-02
depends_on: [TCK-4103]
blocks: []
spec_refs:
  features: []
  models: []
tags: [performance, postgresql, api]
---

## Contexte

Demande du porteur du 2027-01-02 : prendre les cent requêtes les plus lourdes du back-end et les améliorer au maximum. Décisions de
structure : [ADR-0177](../../../adr/0177-une-lecture-ne-demande-pas-deux-fois-la-meme-chose.md).

## Critères d'acceptation

- [x] AC1 — les appels du site sont relevés en le parcourant sous chaque rôle, puis rejoués sur une base de développement multipliée par 30.
- [x] AC2 — les corps de réponse d'avant et d'après sont égaux, hors horodatages, jetons signés et PDF.
- [x] AC3 — aucune requête n'est répétée par ligne dans les listes du haut du classement.
- [x] AC4 — chaque index ajouté est lu par un appel mesuré, et la migration se défait.

## Relevé

Le tableau avant et après des cent appels suit la dernière mesure.
