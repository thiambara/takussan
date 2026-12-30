---
id: TCK-3242
title: "Les tableaux de bord de l'agence, du bailleur et la console rendent un total par devise"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-268--sommes-dargent-qui-ignorent-la-devise"
tags: [api, tableaux-de-bord, console, devises, pistes]
---

## Objectif utilisateur

Un loyer en euros ne s'ajoute plus à un total en francs, ni sur les accueils, ni dans les rapports, ni dans la console.

## Contexte

Réf : **P268.06** du fichier de pistes. `PortfolioMetrics`, `AgencyRevenue` et `PlatformMetricsSnapshotter` sommaient sans lire la devise, et les réponses n'en rendaient aucune.

## Décision du porteur

validé — la forme de P258.03 s'étend aux tableaux de bord de l'agence et du bailleur et à la console : un total par devise, celle de l'agence d'abord, sans conversion ; un taux se calcule par devise, celui de la devise de l'agence est affiché ; le budget de requêtes de l'accueil est tenu ; tests : un loyer en EUR ne change aucun total en XOF, ni les cautions, ni les séries, ni le net reversé

## Delta à produire

- [x] `GET /api/dashboard/agency` et `/api/dashboard/owner` : `finance.currency`, les clés d'avant dans cette devise, `finance.other_currencies` pour le reste ; de même `rent_month`, les séries mensuelles, les tuiles `kpis` et `/api/dashboard/me`.
- [x] `unpaid_rate_percent` se calcule sur les seules échéances de la devise de l'agence.
- [x] `GET /api/agencies/{agency}/stats` : `currency` et `other_currencies`.
- [x] Console : `revenue_30d` (liste et fiche), `money`, `system/metrics`, « Ce mois », rapport du mois et série du revenu rendent `other_currencies`.
- [x] `GET /api/threshold-alerts` rend la `currency` du montant et du seuil.

## Critères d'acceptation

- [x] AC1 — Un loyer, une caution, un impayé et un reversement en EUR ne changent aucun montant XOF, ni les séries, ni le net reversé.
- [x] AC2 — Le taux d'impayés ne bouge pas quand un impayé en EUR s'ajoute.
- [x] AC3 — Une agence en EUR lit ses euros d'abord.
- [x] AC4 — `DashboardQueryBudgetTest` reste sous ses plafonds, inchangés.

## Hors périmètre

- L'affichage : P268.09.
- Le tableau de l'agent : P268.07 ; celui du locataire : P268.10.

## Notes d'implémentation

- Les comptes (`overdue_count`, `received_count`…) couvrent toutes les devises : ils ne s'additionnent pas avec un montant, mais chacun dit combien de pièces il y a.
- La devise de la plateforme est `Currency::default()` (XOF), celle des abonnements : les instantanés quotidiens (`platform_metrics_daily`) ne gardent qu'elle à compter de ce ticket ; les lignes d'avant gardent leur somme mêlée, aucune migration ne les réécrit.
- Un seuil d'alerte se compare au montant de la devise de l'agence.
- La devise du bailleur se lit dans la requête du portefeuille, et baux et loyers du mois en une requête groupée : aucune requête de plus.
- `ROW_SCHEMA_VERSION` passe à 5 (forme des lignes en cache).
- Avant correctif : 6 rouges sur 6.
