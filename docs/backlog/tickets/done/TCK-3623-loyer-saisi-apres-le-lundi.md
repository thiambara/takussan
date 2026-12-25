---
id: TCK-3623
title: "Un loyer enregistré après le lundi entre dans un résumé du bailleur"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#135-ownerweeklydigest-"
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, bailleurs, resume, pistes]
---

## Objectif utilisateur

Le bailleur qui a lu « 1 loyer en retard » lit la semaine suivante que ce loyer a été reçu.

## Contexte

Réf : **P299.05** du fichier de pistes, `validé` par le porteur. Critères accordés : V7 et V1. Le résumé du lundi comptait les loyers par `paid_at`, que l'agence peut saisir dans le passé : un loyer reçu le samedi et saisi le lundi tombait dans une semaine déjà résumée.

## Décision du porteur

> le résumé du bailleur compte un loyer dans la semaine de `marked_paid_at`, à défaut `paid_at` ; sans texte neuf ; le total peut différer des rapports de l'agence, qui comptent par `paid_at` ; test : loyer du samedi saisi le lundi → présent dans un résumé, et un seul

## Delta à produire

- [x] `ResumeDuLundi::contenu` : la semaine d'un loyer reçu est celle de `marked_paid_at`, à défaut `paid_at`.
- [x] Test : `ResumeDuLundiTest`.

## Critères d'acceptation

- [x] AC1 — Loyer du samedi saisi le lundi après le résumé : en retard ce lundi-là, reçu dans le résumé suivant, absent du troisième.
- [x] AC2 — Paiement sans `marked_paid_at` (en ligne) : compté dans la semaine de `paid_at`, comme avant.

## Hors périmètre

- Les rapports et le registre de l'agence comptent toujours par `paid_at`.
- Aucun texte neuf.

## Notes d'implémentation

- Ablation : l'ancien filtre laisse rouge le test du loyer saisi tard ; le repli sur `paid_at` retiré, 3 rouges.
