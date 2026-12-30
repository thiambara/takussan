---
id: TCK-3140
title: "Encaisser, facturer ou reverser relit la synthèse du mois et la balance âgée"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-258--finances-et-rapprochement"
tags: [front, finances, cache, pistes]
---

## Objectif utilisateur

Après un encaissement, l'admin lit tout de suite le nouveau total dû, sans recharger la page.

## Contexte

Réf : **P258.04** du fichier de pistes, `retenu · autonome` (A1). La ligne payée quittait la liste, mais « 500 000 F
dus sur 2 échéances » restait en tête d'écran jusqu'à cinq minutes. Seuls « Approuver » et « Refuser » en ligne
relisaient la synthèse, par un prédicat à eux.

## Contraintes strictes (métier)

- Aucun montant ni aucune écriture ne change : seules des lectures repartent.
- La règle est écrite une fois, dans les clés de la famille, et portée par la mutation, pas par l'écran.

## Delta à produire

- [x] `agencyReportingKeys.finance` : la famille en tête de clé, que toute mutation peut relire sans connaître l'agence.
- [x] Encaissement d'une échéance (écran, bail, carte du fil) et d'une pénalité ; facture créée, envoyée, payée,
  annulée ; reversement créé, approuvé, versé, échoué, annulé ; facture d'intervention payée.
- [x] Le prédicat local de `ReversementsAApprouver` disparaît.

## Critères d'acceptation

- [x] AC1 — « Encaisser un paiement » depuis « Impayés » : le total dû en tête suit, sans recharger.
- [x] AC2 — Chacun des 13 gestes relit une fois la synthèse et une fois la balance âgée.

## Hors périmètre

- Les paiements de réservation (`lib/queries/bookings.ts`), qui entrent aussi dans l'« Encaissé » et ne relisent pas la
  synthèse : la piste ne les cite pas.

## Notes d'implémentation

- La clé passe de `['agencies', id, 'finance', …]` à `['agency-finance', id, …]` : l'agence au milieu interdisait
  l'invalidation par préfixe, donc `relireSurErreur`. Rien n'invalidait le préfixe `['agencies', …]`.
- Avant correctif : 14 rouges sur 14. Ablation (famille renommée) : 14 rouges.
