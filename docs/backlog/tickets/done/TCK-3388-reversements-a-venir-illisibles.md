---
id: TCK-3388
title: "Le bailleur ne lit plus « Aucun reversement programmé » quand ses reversements n'ont pas pu être lus"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

Le bailleur qui consulte ses rapports pendant une panne sait que ses reversements n'ont pas été lus, au lieu de croire qu'aucun ne l'attend.

## Contexte

Réf : **P286.05** du fichier de pistes. `fetchUpcomingOwnerPayouts` rendait `[]` sur toute erreur, et ses deux lecteurs (la vue d'ensemble et l'onglet « Reversements » des rapports) affichaient l'état vide.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- L'état vide est réservé à une lecture réussie et vide, comme P269.10 (TCK-3283).
- Aucun montant n'est calculé ni écrit autrement.

## Delta à produire

- [x] `fetchUpcomingOwnerPayouts` rend `null` quand la lecture échoue.
- [x] Les deux lecteurs disent l'échec (`EchecDuRendu`, TCK-3380).

## Critères d'acceptation

- [x] AC1 — Lecture en échec, dans les deux blocs : une alerte et « Réessayer », jamais « Aucun reversement programmé ».
- [x] AC2 — Lecture réussie et vide : l'état vide, sans alerte.

## Hors périmètre

- L'accueil du bailleur, qui lit ses reversements depuis le navigateur par une autre fonction.

## Notes d'implémentation

- Ablation de la lecture et des deux lecteurs : trois cas rouges sur neuf.
