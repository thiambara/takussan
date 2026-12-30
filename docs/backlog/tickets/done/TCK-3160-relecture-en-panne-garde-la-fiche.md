---
id: TCK-3160
title: "Une relecture en panne garde la fiche ouverte et la saisie en cours"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
    - "docs/features.md#13-réservations-courte-durée--visites"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-262--écran-resté-ouvert-quand-le-droit-tombe-ou-que-la-relecture-échoue"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

La personne qui remplit une fiche sur une connexion faible garde ce qu'elle a saisi, et ses photos en attente,
quand la fiche se relit et que cette relecture échoue.

## Contexte

Réfs : **P262.02** et **P262.03** du fichier de pistes, même cause.

La branche d'erreur ne regardait pas si une réponse était déjà à l'écran. Une relecture en 503 ou en 429 démontait
la fiche, et l'état local avec elle. TCK-3150 (AC2) a écrit la règle inverse pour la fiche du document.

## Contrat de données

Aucun changement d'API.

## Direction UX / Artistique

Rien de neuf à l'écran.

## Contraintes strictes (métier)

- Une panne garde la dernière réponse ; un refus (403) ou une absence (404) la remplace.
- Un premier chargement en échec garde son écran d'erreur et sa reprise (TCK-2814).

## Delta à produire

- [x] La règle écrite une fois, à côté de `natureDeLErreur`.
- [x] `QueryBoundary`, et les fiches qui recopiaient la branche : réservation, visite, bail, vérification de
  l'agence, document.
- [x] Tests de comportement sur chaque fiche, et une garde sur les fiches neuves.

## Critères d'acceptation

- [x] AC1 — État des lieux de terrain, relecture en 503 ou 429 : l'élément qualifié et non enregistré reste.
- [x] AC2 — Deux photos, la relecture de la première et l'envoi de la seconde en 503 : la seconde attend toujours.
- [x] AC3 — Visite, relecture en 503 ou 429 : la note tapée reste.
- [x] AC4 — Réservation, bail, intervention (deux fiches), vérification de l'agence : 503 garde, 403 remplace.

## Hors périmètre

- Une session coupée (401) reste une « panne » pour `natureDeLErreur`, donc garde la fiche : ce qu'elle doit
  faire attend le porteur (P262.08).
- `StatementDetail`, `PropertyModerationDetail` et `agency-detail` ont la même branche ; la garde les nomme.

## Notes d'implémentation

- Avant correctif : 10 rouges sur 16, tous parce que la fiche avait disparu.
- Ablation : sans la clause du refus, 6 rouges.
- `QueryBoundary` sert aussi des listes : elles gardent désormais leurs lignes quand leur relecture tombe en panne.
- Piège du test : React Query prévient ses observateurs au tour suivant. Sans `api.auRepos()` après
  `refetchQueries`, cinq de ces tests étaient verts sans le correctif.
