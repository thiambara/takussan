---
id: TCK-3244
title: "Les commissions se rendent par devise, et un paiement de deux devises est refusé"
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
tags: [api, front, commissions, devises, pistes]
---

## Objectif utilisateur

Un agent à qui l'on doit 60 000 F et 300 € lit ces deux montants, jamais 60 300 F.

## Contexte

Réf : **P268.07** du fichier de pistes. Le résumé, le relevé, le rapport d'équipe et le tableau de l'agent sommaient des lignes de devises différentes ; un paiement groupé annonçait la somme mêlée.

## Décision du porteur

validé — les commissions dues, gagnées et payées se rendent par devise dans le résumé, le relevé, le rapport d'équipe et le tableau de l'agent ; payer ensemble des lignes de deux devises est refusé (422 `commission.mixed_currencies`), rien n'est payé ; message, en `fr` : « Ces commissions sont dans des devises différentes : payez-les séparément. », en `en` : « These commissions are in different currencies: pay them separately. », et le texte français en `wo` ; tests : une ligne en EUR ne change pas le dû en XOF, paiement mêlé → 422 et lignes inchangées

## Delta à produire

- [x] Résumé, `meta.totals`, rapport d'équipe, fiche du membre et tableau de l'agent : la devise de l'agence garde ses clés, `currency` la nomme, les autres suivent dans `other_currencies`.
- [x] `POST /api/commissions/settle` sur deux devises : 422 `commission.mixed_currencies`, rien n'est payé.
- [x] Écrans : un montant par devise ; « Solder » dit pourquoi et reste inactif tant que deux devises sont cochées ; le montant annulé suit la même règle.

## Critères d'acceptation

- [x] AC1 — Une ligne en EUR ne change pas le dû en XOF.
- [x] AC2 — Paiement mêlé : 422, lignes inchangées, aucun avis.
- [x] AC3 — L'écran « Solder » : « 290 000 F + 300,00 € », bouton inactif, puis actif une fois une devise décochée.

## Hors périmètre

- Aucune conversion ; l'ordre du résumé et le tri de l'équipe restent sur la devise de l'agence.

## Notes d'implémentation

- Le tableau de l'agent est borné à 25 requêtes (`DashboardQueryBudgetTest`) : lire la devise en ajoutait une, les trois lectures du grand livre n'en font plus qu'une.
- Avant correctif : 4 rouges sur 5 côté API ; ablation des écrans : 3 rouges sur 3.
