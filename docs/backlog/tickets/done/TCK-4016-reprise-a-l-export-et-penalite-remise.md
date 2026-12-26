---
id: TCK-4016
title: "L'export des reversements porte la reprise ; la pénalité rendue se dit remise à la quittance et à l'échéancier"
status: done
phase: P1
family: polish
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
    - "docs/models-spec.md#28-payout-"
    - "docs/models-spec.md#107-payoutclawback-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-346--ce-quun-amendement-dadr-chiffre-ou-nomme-et-que-le-code-livré-ne-tient-pas"
tags: [payments, payouts, exports]
---

## Objectif utilisateur

Les colonnes de l'export donnent le net, et une pénalité rendue au locataire n'est plus dite acquittée.

## Contexte

Réf : **P346.06** du fichier de pistes, `validé`. L'export donnait brut, commission et frais sans la reprise. Une pénalité de 7 500 F rendue restait « acquittée » à la quittance, dans un total de 157 500 F, et « réglée » à l'échéancier.

## Décision du porteur

> l'export des reversements gagne la colonne `clawback_amount`, après `fees_amount` ; à la quittance et à l'échéancier, la part de pénalité rendue se dit « remise », avec son montant, et le « Total acquitté » en est diminué, remise partielle comprise ; la quittance se rend à chaque téléchargement, donc une ancienne se corrige aussi ; tests : reversement avec reprise → brut moins commission moins frais moins reprise égale le net ; loyer de 150 000 dont la pénalité de 7 500 a été rendue → « remise », total 150 000 ; remise partielle → la part gardée reste acquittée ; pénalité jamais rendue → inchangé ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/export/payouts` : colonne `clawback_amount`, après `fees_amount`
- L'échéancier lit `late_fee_refund_amount`, déjà rendu par `LeasePaymentResource`

## Delta à produire

- [x] `ExportDataService::payouts` et sa requête
- [x] `pdf/receipts/rent.blade.php` : la part gardée acquittée, la part rendue remise, le total diminué
- [x] `LeaseSchedule.tsx` : « remise », en entier ou en partie

## Critères d'acceptation

- [x] Chaque ligne de l'export : brut − commission − frais − reprise = net
- [x] Pénalité de 7 500 rendue en entier : « remise », total 150 000
- [x] Rendue de 3 000 : 4 500 acquittée, 3 000 remise, total 154 500
- [x] Jamais rendue : inchangé

## Hors périmètre

- L'historique du locataire (`HistoriqueDuLocataire.tsx`) et la page du lien de paiement disent encore « réglée » d'une pénalité rendue : la décision nomme la quittance et l'échéancier

## Notes d'implémentation

- La quittance est un acte rendu en français quelle que soit la langue du lecteur (TCK-672) : son texte reste dans le gabarit. Les textes `en` et `wo` sont ceux de l'échéancier.
- L'export lit une liste de colonnes à part (`query()`) : la colonne s'y ajoute aussi, sinon elle vaut 0 sans erreur.
- Ablations : colonne retirée de l'export 1 rouge, total non diminué 2, remise ignorée à l'échéancier 2.
