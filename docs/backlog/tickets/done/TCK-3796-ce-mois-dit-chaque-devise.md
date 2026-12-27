---
id: TCK-3796
title: "« Ce mois » de la console dit l'argent encaissé dans chaque devise"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [front, console, devises, pistes]
---

## Objectif utilisateur

Un opérateur lit à l'accueil de la console tout l'argent du mois, devise par devise, comme dans les Rapports.

## Contexte

Réf : **P328.02** du fichier de pistes. `GET /api/admin/console/home` sert `other_currencies` sur `collected` et `platform_fees` depuis TCK-3242 ; ni le type, ni les deux dessins de « Ce mois » ne la lisaient, alors que `BandeauDuMois` la dit pour le même mois.

## Delta à produire

- [x] Type `ChiffreDuMois` : `other_currencies`.
- [x] Bureau : l'encaissé et les frais de la plateforme en francs, puis dans chaque autre devise.
- [x] Téléphone : l'encaissé, de même, en notation abrégée.
- [x] Test : les deux dessins avec deux devises.

## Critères d'acceptation

- [x] AC1 — « 50 000 F CFA + 2 700,00 € » au bureau, « 50 k F + 2,7 k € encaissés » au téléphone.
- [x] AC2 — La variation et le taux de prélèvement restent ceux des francs.
- [x] AC3 — Un chiffre sans autre devise ne change pas.

## Hors périmètre

- Les files « Paiements en échec » et « Reversements à approuver » (P328.04).
- L'API ne change pas.

## Notes d'implémentation

- `avecLesAutresDevises()` des Rapports prend la clé du flux en paramètre de type : les deux écrans partagent la même écriture, zéro franc compris (« 0 F + 1 000 € »).
- Ablation : lecture d'avant remise au seul dessin du téléphone, le test rougit ; avant tout correctif, il rougissait au bureau.
