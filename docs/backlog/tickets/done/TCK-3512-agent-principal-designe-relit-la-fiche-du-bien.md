---
id: TCK-3512
title: "Désigner l'agent principal relit la fiche du bien"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-504]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-298--geste-réussi-quune-page-rendue-au-serveur-ne-montre-pas"
tags: [front, biens, pistes]
---

## Objectif utilisateur

L'agence qui désigne un autre agent principal lit le même nom dans toute la fiche du bien.

## Contexte

Réf : **P298.01** du fichier de pistes. Le panneau marquait le nouvel agent, l'en-tête et la carte du responsable, servis par la page, nommaient toujours l'ancien.

## Delta à produire

- [x] Au succès de la désignation, la page serveur se relit, comme après un changement de titulaire.

## Critères d'acceptation

- [x] Désignation réussie : la page se relit une fois.
- [x] Désignation refusée : aucune relecture, le refus s'affiche comme avant.

## Hors périmètre

- Les autres gestes de la fiche du bien : l'explorateur les a trouvés justes.

## Notes d'implémentation

- Rouge avant le correctif : `refresh` appelé 0 fois.
