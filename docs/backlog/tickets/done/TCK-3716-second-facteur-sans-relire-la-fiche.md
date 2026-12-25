---
id: TCK-3716
title: "Un refus de second facteur ne fait plus relire la fiche ouverte : la saisie reste"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-316--navigations-que-lapplication-décide-seule-pendant-une-saisie"
tags: [front, auth, pistes]
---

## Objectif utilisateur

La personne dont le support a réinitialisé le second facteur garde la fiche qu'elle modifie, et sa saisie.

## Contexte

Réf : **P316.06** du fichier de pistes. `RelireAuRefus` relisait la page sur tout 403, second facteur compris ; la mise en page renvoyait alors vers l'enrôlement.

## Décision du porteur

> validé — `RelireAuRefus` écarte les deux codes de second facteur : la fiche reste à l'écran, et l'écriture suivante enrôle sur place par `GardeDoubleFacteur` ; l'adresse de retour de l'enrôlement attend ; tests : 403 de second facteur → aucune navigation, saisie gardée

## Delta à produire

- [x] `RelireAuRefus` écarte `two_factor_required` et `two_factor_step_up_required`.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Bloc déjà lu, relu en 403 avec l'un des deux codes : aucune relecture de la page, saisie gardée.
- [x] AC2 — Tout autre 403 relit la page, comme avant, même après un refus de second facteur.

## Hors périmètre

- L'adresse de retour de l'enrôlement, que la décision laisse en attente.

## Notes d'implémentation

- Ablation : la condition retirée, les deux cas neufs rougissent (`refresh` appelé une fois).
