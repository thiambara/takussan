---
id: TCK-3151
title: "Une promesse écrite pendant que l'assistant lit le fil est relevée au passage suivant"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0131-le-copilote-du-fil-propose-au-personnel-et-n-envoie-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-261--copilote-du-fil-et-services-dia"
tags: [back, messagerie, copilote, ia, pistes, adr-0131]
---

## Objectif utilisateur

L'agent voit toute promesse du fil, même écrite pendant que l'assistant travaillait.

## Contexte

Réf : **P261.01** du fichier de pistes.

Le relevé suivant repart de l'heure du dernier appel réussi. Cette heure est celle de la fin de l'appel, alors que le
fil a été lu avant son départ : un message arrivé entre les deux n'entre jamais dans la fenêtre à relever.

## Contraintes strictes (métier)

- Aucun appel au modèle sans message neuf.
- Aucune colonne neuve.

## Delta à produire

- [x] `PromessesDuFil::premierNouveau()` part du départ de la dernière chaîne d'appels réussie.
- [x] Tests dans `CopilotePromessesTest`.

## Critères d'acceptation

- [x] AC1 — Un message écrit pendant un appel est dans la `fenetre` de l'appel suivant.
- [x] AC2 — Une fois ce message lu, une nouvelle demande ne fait aucun appel.
- [x] AC3 — Quand un premier modèle a échoué avant le succès, la borne remonte à son départ, jamais à un passage plus ancien.

## Hors périmètre

- Les fils plus longs que le plafond de lecture (P261.06).

## Notes d'implémentation

- Le départ se déduit de `created_at` et de `duration_ms`. `created_at` est tronqué à la seconde : la borne est donc
  trop tôt d'une seconde au plus, jamais trop tard. Un message écrit juste avant un appel peut être relu une fois de plus ;
  `garder()` écarte le doublon. Deux tests existants avançaient d'une seconde, ils avancent de deux.
- `duration_ms` vient de `hrtime()`, que `travel()` ne déplace pas : le test de AC1 attend deux vraies secondes.
- Ablation : sans la durée, les tests de AC1 et AC3 rougissent ; sans la remontée des maillons, celui de AC3.
