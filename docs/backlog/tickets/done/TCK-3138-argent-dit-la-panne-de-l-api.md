---
id: TCK-3138
title: "Le point du mois d'« Argent » dit la panne de l'API au lieu d'un mois vide"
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
  design:
    - "docs/design-guidelines.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-258--finances-et-rapprochement"
tags: [front, finances, erreurs, pistes]
---

## Objectif utilisateur

Quand l'API ne répond pas, l'admin d'agence lit que la lecture a échoué, et non qu'aucun loyer n'est entré.

## Contexte

Réf : **P258.05** du fichier de pistes, `retenu · autonome` (A1 : le guide de design prescrit `ErrorState` avec
« Réessayer »). Toutes lectures en 500, l'écran affirmait « Aucun encaissement ce mois-ci. », la carte des plus
anciens disparaissait sans un mot et les tuiles restaient en squelette sans fin.

## Contraintes strictes (métier)

- Aucun texte neuf : les phrases d'erreur existent déjà.
- Un refus (403) ne propose pas « Réessayer » (`natureDeLErreur`).

## Delta à produire

- [x] Tuiles : une synthèse en panne rend un bloc d'erreur à leur place.
- [x] « Derniers encaissements », « impayés les plus anciens » et « reversements à approuver » distinguent l'erreur du vide.
- [x] `syntheseEnCours`, que rien ne lisait, est retiré du contexte.

## Critères d'acceptation

- [x] AC1 — Historique en 500 : « Aucun encaissement ce mois-ci » n'est jamais affiché, au bureau comme au téléphone.
- [x] AC2 — Synthèse en 500 : aucun squelette ne reste, et « Réessayer » fait revenir les tuiles.
- [x] AC3 — Synthèse en 403 : la phrase d'avant, sans « Réessayer ».
- [x] AC4 — Les deux cartes « À faire » restent à l'écran, avec leur erreur et « Réessayer ».

## Hors périmètre

- Le registre des encaissements, qui disait déjà son erreur (sans « Réessayer »).

## Notes d'implémentation

- L'erreur ne s'affiche que si rien n'a jamais été reçu : une relecture de fond qui échoue garde les lignes à l'écran.
- Ablation (les deux fichiers d'avant) : 6 rouges sur 9 ; les 3 verts sont les non-régressions (403, mois vraiment vide).
