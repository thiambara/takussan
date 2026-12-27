---
id: TCK-3376
title: "« Mettre en avant » garde la recherche quand les profils, le solde ou les offres se relisent mal"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-284--écran-démonté-par-la-lecture-dont-il-dépend"
tags: [front, credits, resilience, saisie, pistes]
---

## Objectif utilisateur

La personne qui choisit un bien à mettre en avant garde son dialogue et sa recherche quand la page Crédits se relit.

## Contexte

Réf : **P284.09**. La page attendait `profils` à chaque relecture, alors qu'ils ne choisissent qu'un libellé, et remplaçait
tout, dialogue compris, dès que le solde se relisait en panne.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Une panne garde la dernière réponse ; un refus ou une absence la remplace (TCK-3160).
- L'état « réservé » (403, 422 `credits.no_space`) ne change pas ; aucun montant ni aucune règle d'achat non plus.

## Delta à produire

- [x] La page n'attend les profils que jusqu'à leur premier verdict, échec compris.
- [x] Le solde relu en panne garde la page, et ses autres lectures continuent.
- [x] Le corps du dialogue garde la recherche quand le solde ou les offres se relisent mal.

## Critères d'acceptation

- [x] AC1 — Profils en 500 : le même champ garde son texte après deux relectures, au bureau et au téléphone.
- [x] AC2 — Solde ou offres relus en 503 : même champ, même texte.
- [x] AC3 — Solde en 503 : la page suivante des mises en avant se lit encore.
- [x] AC4 — Solde en 403 : l'état « réservé » remplace la page.

## Hors périmètre

- Le dialogue de la page d'un bien (`BoostDialog`) juge encore son erreur par `isError` ; son choix vit dans le hook, pas
  dans l'arbre remplacé (lu, non joué).

## Notes d'implémentation

- Corriger la page seule ne suffisait pas : le corps du dialogue effaçait lui aussi la recherche (`echecDesOffres`).
- Les relectures des tests se font hors d'`act()`, avec 20 ms de réponse : `act` regroupe les rendus, le squelette ne se
  monte jamais, et le test des profils était vert sans le correctif.
- Ablation, morceau par morceau : attente des profils, 2 rouges ; erreur de la page, 3 ; `accessible`, 1 (AC3) ;
  `echecDesOffres`, 4.
