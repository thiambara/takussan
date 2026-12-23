---
id: TCK-3230
title: "Un relevé de gérance en échec n'arrête plus l'envoi mensuel des autres"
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
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-268--sommes-dargent-qui-ignorent-la-devise"
tags: [back, argent, pistes, adr-0039]
---

## Objectif utilisateur

Recevoir son relevé du mois, même si celui d'un autre bailleur, d'une autre agence parfois, ne se calcule pas.

## Contexte

Réf : **P268.02** du fichier de pistes.

La commande parcourt les bailleurs de toutes les agences sans isoler aucun échec : un loyer dans une autre devise que celle de
l'agence (`payout.mixed_currencies`) l'arrêtait net. Sa marque d'envoi, posée avant le calcul, faisait ensuite sauter ce bailleur
à la relance, qui sortait en succès. Classée A1 : l'attendu est écrit par TCK-594 et le docblock de la commande.

## Contraintes strictes (métier)

- Aucun montant ni aucun texte ne change.
- Un bailleur déjà avisé ne l'est pas deux fois.

## Delta à produire

- [x] `SendOwnerStatements` : chaque bailleur isolé, marque rendue sur échec, échec journalisé sans donnée personnelle, sortie en échec.
- [x] Test dans `OwnerStatementTest`.

## Critères d'acceptation

- [x] AC1 — Un loyer en EUR chez un bailleur → les autres, de son agence et d'une autre, ont leur instantané et leur avis ; la commande sort en échec, à chaque relance.
- [x] AC2 — La cause levée → la relance le sert, sort en succès, et n'avise personne deux fois.

## Hors périmètre

- Le calcul du relevé d'un bailleur à deux devises : P268.01.

## Notes d'implémentation

- Un processus tué entre la marque et l'envoi la laisse posée, comme avant : seul un échec levé la rend.
- Le journal porte les identifiants et la forme sûre de l'exception, jamais son message (ADR-0044).
- Deux ablations rougissent : la marque gardée, la sortie en succès.
