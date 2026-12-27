---
id: TCK-3394
title: "L'assistant de publication dit que le choix du bailleur n'a pas pu être proposé"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

Le membre d'une agence qui saisit un bien pendant une panne sait qu'il manque le choix du bailleur, et peut le redemander, au lieu de publier le bien à son propre nom sans le savoir.

## Contexte

Réf : **P286.08** du fichier de pistes. L'agence illisible retirait le choix sans un mot, et l'API prend alors l'auteur comme titulaire.

## Décision du porteur (déléguée)

> dire l'échec sans bloquer : quand l'agence n'a pas pu être lue et que le profil actif publie avec `properties.create` et `properties.update_any`, l'assistant montre, à la place du choix du bailleur, le libellé existant du champ (« Au nom de qui saisissez-vous ce bien ? ») suivi de l'erreur commune et de « Réessayer », qui relit la page sans perdre la saisie ; aucun texte neuf, la publication reste possible, et rien ne change pour une proposition, un profil sans ces deux droits ou une agence lue

## Delta à produire

- [x] La page passe `choixDuBailleurIllisible` quand l'agence n'a pas pu être lue et que le profil actif tient les deux droits.
- [x] L'assistant montre le libellé du champ, l'erreur commune et « Réessayer » (`EchecDuRendu`).

## Critères d'acceptation

- [x] AC1 — Agence illisible, les deux droits tenus : libellé, erreur, « Réessayer » qui relit la page ; le choix revient et la saisie reste.
- [x] AC2 — La publication reste possible, sans `owner_id`.
- [x] AC3 — Proposition, droit manquant, compte sans agence ou agence lue : rien ne change.

## Hors périmètre

- Un espace particulier dont l'agence ne se lit pas voit aussi cette erreur le temps de la panne : on ne sait pas encore qu'il l'est (limite acceptée par la décision).

## Notes d'implémentation

- `EchecDuRendu` est repris à l'identique de la PR #1962 (TCK-3380), pas encore fusionnée : les deux ajouts sont les mêmes octets, donc sans conflit.
- Ablation : signal retiré de la page, 1 rouge ; condition sur les droits retirée, 2 rouges.
