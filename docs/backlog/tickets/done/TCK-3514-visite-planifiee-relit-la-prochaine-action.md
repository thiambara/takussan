---
id: TCK-3514
title: "Une visite planifiée depuis la fiche ou la liste relit la prochaine action"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2589, TCK-2590]
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-298--geste-réussi-quune-page-rendue-au-serveur-ne-montre-pas"
tags: [front, crm, pistes]
---

## Objectif utilisateur

L'agent qui vient de planifier une visite la lit aussitôt comme prochaine action du client.

## Contexte

Réf : **P298.02** du fichier de pistes. La carte « Prochaine action » et la ligne de la liste viennent de la page serveur ; la feuille de planification ne la relisait pas, et « Rien de prévu » restait affiché.

## Delta à produire

- [x] Au succès de la planification, la page se relit : bouton du bureau et barre du téléphone sur la fiche, « Planifier » dans la liste.
- [x] Le bouton « Planifier une visite » transmet la réussite de sa feuille à la page qui le monte.

## Critères d'acceptation

- [x] Visite planifiée depuis chacune des trois entrées : la page se relit une fois.
- [x] La feuille de succès reste ouverte pendant la relecture.
- [x] Planification refusée : aucune relecture.

## Hors périmètre

- La fiche du bien et l'agenda montent le même bouton : ils ne passent pas le rappel, rien n'y change.
- Le fil du client après la planification : TCK-3516.

## Notes d'implémentation

- `onPlanifiee` traversait déjà le bouton à l'exécution, par le reste des props ; le type le refusait. Il est maintenant déclaré et passé explicitement.
- Ablation : le rappel non transmis à la feuille rougit `PlanifierUneVisite.test.tsx`. Avant le correctif, les trois entrées étaient rouges.
