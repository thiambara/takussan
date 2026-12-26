---
id: TCK-4010
title: "Le relevé de gérance (PDF et CSV) montre chaque reprise, et ses lignes font son total"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#107-payout"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-346--ce-quun-amendement-dadr-chiffre-ou-nomme-et-que-le-code-livré-ne-tient-pas"
tags: [payments, payouts]
---

## Objectif utilisateur

Le bailleur retrouve sur le PDF et le CSV de son relevé la reprise qui diminue son net, et l'addition des lignes donne le total.

## Contexte

Réf : **P346.03** du fichier de pistes, `validé`. Le total du relevé était déjà diminué de la reprise, sans aucune ligne qui le dise : sur un mois à 18 000 F de net et 135 000 F repris, le document annonçait −117 000 F sous une seule ligne de 18 000 F.

## Décision du porteur

> le relevé de gérance montre chaque reprise de la période, sans recalculer aucun montant : au PDF, un tableau des reprises (date, remboursement, commission rendue, net repris) entre les biens et le total, avec le libellé `money_out.statement.clawback` ; au CSV, une ligne `clawbacks` par reprise, remboursement et commission rendue en négatif ; tests, par les routes : mois avec reprise → la ligne est au PDF et au CSV, et la somme des montants moins les commissions égale `totals` ; mois sans reprise → documents inchangés ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/owner-statements/csv` : une ligne `clawbacks` par reprise (date du remboursement, montant remboursé et commission rendue, négatifs)
- `GET /api/owner-statements/pdf` : un groupe « Reprise » entre les biens et le total

## Delta à produire

- [x] `OwnerStatementController` : les lignes `clawbacks` du CSV
- [x] `pdf/statements/owner.blade.php` : le groupe des reprises, absent sans reprise
- [x] `lang/{fr,en,wo}/money_out.php` : trois libellés, texte français en `wo`

## Critères d'acceptation

- [x] La somme des lignes du CSV vaut le net du total, avec et sans reprise
- [x] Le PDF montre date, remboursement, commission rendue et net repris
- [x] Un mois sans reprise ne change pas

## Hors périmètre

- Les lignes de reprise du rectificatif CSV gardent leur forme

## Notes d'implémentation

- Un instantané ancien n'a pas la clé `clawbacks` : la lecture se replie sur une liste vide.
- Ablation : la vue remise à son état d'avant → 1 rouge ; le contrôleur remis à son état d'avant → 1 rouge.
- Piège : une requête de test repose la locale à `en` ; la poser après elle, juste avant de rendre la vue.
