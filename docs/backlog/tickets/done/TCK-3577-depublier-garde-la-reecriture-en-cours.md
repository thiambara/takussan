---
id: TCK-3577
title: "« Dépublier » le texte d'un lieu n'efface plus la réécriture en cours"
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
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-303--formulaires-recopiés-dune-lecture-quand-cette-lecture-se-relit-avec-succès-pendant-la-saisie"
tags: [front, super-admin, lieux, saisie, pistes]
---

## Objectif utilisateur

L'opérateur qui retire un texte faux du site pendant qu'il le corrige garde sa correction.

## Contexte

Réf : **P303.05** du fichier de pistes. L'éditeur (ADR-0141 § 5) était monté sous une clé tirée de `updated_at` : toute écriture, même du seul état de publication, le remontait.

## Décision du porteur (déléguée)

> validé (délégué) — garder la saisie : l'éditeur du texte d'un lieu ne repart de ce que l'API rend que si le texte lui-même (chapeau, corps ou signature) a changé, et non plus à chaque date de modification ; « Dépublier » reste offert pendant une saisie et la garde ; après « Enregistrer » et « Rédiger un brouillon », l'éditeur repart toujours de la réponse ; « Publier » reste fermé tant que la saisie n'est pas enregistrée ; aucun texte neuf, aucun changement d'API ; tests : saisie puis « Dépublier » → la saisie reste, l'état passe à « Brouillon » et « Publier » est fermé ; relecture où seul l'état de publication a changé → la saisie reste ; enregistrement réussi → plus rien n'est dit modifié ; reste : le texte changé par un autre pendant une saisie, qui remplace toujours la saisie sans le dire (garder la saisie demande un message neuf et une règle pour l'enregistrement qui écraserait le texte de l'autre)

## Delta à produire

- [x] L'éditeur ne repart de la lecture que si le chapeau, le corps ou la signature a changé.
- [x] « Enregistrer » et « Rédiger un brouillon » repartent toujours de la réponse.

## Critères d'acceptation

- [x] AC1 — Saisie, puis « Dépublier » : la saisie reste, l'état passe à « Brouillon », « Publier » est fermé.
- [x] AC2 — Relecture où seul l'état de publication a changé : la saisie reste.
- [x] AC3 — Enregistrement réussi : plus rien n'est dit modifié, même si l'API rend le texte d'avant.
- [x] AC4 — Un brouillon de l'IA remplace la saisie, même s'il redit le texte d'avant.

## Reste à faire

le texte changé par un autre pendant une saisie, qui remplace toujours la saisie sans le dire (garder la saisie demande un message neuf et une règle pour l'enregistrement qui écraserait le texte de l'autre)

## Hors périmètre

- L'API et les textes de l'écran, inchangés.

## Notes d'implémentation

- Une clé tirée du seul contenu ne remonte pas l'éditeur quand la réponse redit le texte d'avant (espaces rognés) : la saisie est donc reposée dans `onSuccess`, pour ces deux gestes seulement.
- Sans le correctif : AC1 et AC2 rouges. Sans cette repose : AC3 et AC4 rouges.
