---
id: TCK-4008
title: "Un reversement ramené à zéro par une reprise se clôt sans déclarer de paiement"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
    - "docs/models-spec.md#107-payoutclawback-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-346--ce-quun-amendement-dadr-chiffre-ou-nomme-et-que-le-code-livré-ne-tient-pas"
tags: [back, front, paiements, reversements, pistes]
---

## Objectif utilisateur

L'agent clôt un reversement que la reprise a ramené à zéro sans inventer des espèces, et la fiche lui dit pourquoi rien n'est à payer.

## Contexte

Réf : **P346.02** du fichier de pistes, `validé`. Critère accordé : V1 (geste qui enregistre un paiement). À net nul, `mark-processed` exigeait un moyen et une référence, et la seule issue, sans destination vérifiée, était de déclarer des espèces.

## Décision du porteur

> un reversement à `net_amount = 0` se marque versé sans moyen de paiement, sans référence, sans destination et sans appel au fournisseur, et son approbation ne fige aucune destination (ADR-0039, amendement du 2026-10-24, point 2.6) ; un moyen envoyé quand même n'est pas enregistré ; second facteur, séparation des tâches et approbations inchangés ; la fiche ne demande rien et dit « compensé par une reprise » ; tests, par la route : net 0 et corps vide → 200, aucun moyen ni appel ; net positif et corps vide → 422 ; destination non vérifiée et net 0 → 200 ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `POST /api/payouts/{id}/mark-processed` : à net nul, corps vide accepté ; moyen, référence et destination, prévus ou envoyés, s'enregistrent nuls.
- `POST /api/payouts/{id}/approve` : à net nul, aucune destination figée.

## Delta à produire

- [x] `GestesDuReversement::sansVersement()`, lu par `PayoutService::approve()`, `markProcessed()` et `MarkProcessedPayoutRequest`.
- [x] `PayoutDetailDialog` : ni champ ni destination à net nul, et la phrase « Compensé par une reprise de … ».
- [x] Tests : `PayoutClawbackTest`, `PayoutDetailDialog.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Net nul, corps vide : 200, aucun moyen, aucune référence, aucun appel au fournisseur.
- [x] AC2 — Net nul, destination non vérifiée : l'approbation et le paiement passent.
- [x] AC3 — Un moyen envoyé quand même n'est pas enregistré.
- [x] AC4 — Net positif, corps vide : 422.
- [x] AC5 — La fiche ne demande rien à net nul et nomme la reprise.

## Hors périmètre

- L'avis `payout.processed` au bailleur part toujours et dit « un reversement de 0 F CFA vous a été versé » : son texte n'est pas dans la décision.
- Second facteur, séparation des tâches et approbations : inchangés.

## Notes d'implémentation

- Un net nul sans reprise (frais égaux au net) suit la même règle ; la fiche dit alors « Net à zéro », sans parler de reprise.
- Un moyen et une destination prévus à la préparation sont effacés au paiement : les garder ferait lire un versement qui n'a pas eu lieu.
- Le test de la fiche passe par le harnais dans un fichier à part : `PayoutDetailDialog.capacites.test.tsx` double encore les hooks par `vi.mock`.
- Hypothèse : le wolof est en pause, les deux clés neuves portent le français en `wo`.
- Ablations : règle retirée du paiement seul → 2 rouges ; écran sans la règle → 3 rouges sur 4 (le témoin reste vert).
