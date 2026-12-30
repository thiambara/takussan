---
id: TCK-3680
title: "Le dialogue de suppression du compte nomme l'agence qui fermera avec lui"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3661]
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#2-agency"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-318--agence-fermée-par-leffacement-de-son-dernier-administrateur-avec-des-dossiers-en-cours"
tags: [back, front, account, agency, pistes]
---

## Objectif utilisateur

Le seul administrateur d'une agence apprend, avant de confirmer la suppression de son compte, que son agence fermera avec lui.

## Contexte

Réf : **P318.05** du fichier de pistes. `ErasedAgencyAdmin` décide déjà quelle agence passe `inactive` à l'exécution (ADR-0048, amendement du 2026-10-24, point 1), mais ni l'API ni le dialogue ne le disaient d'avance.

## Décision du porteur (déléguée)

> dans le dialogue de suppression du compte, avant la confirmation, une phrase par agence active que l'effacement fermerait, selon la règle même de l'exécution (`ErasedAgencyAdmin`) rendue par l'API : « Votre agence {agence} fermera avec votre compte. », et « Votre espace {agence} fermera avec votre compte. » pour un espace individuel ; rien quand aucune agence ne fermerait ; le parcours, les obligations et l'effacement ne changent pas ; textes en `fr` et `en`, texte français en `wo` ; tests : seul administrateur sans autre personnel → la phrase, autre administrateur actif → aucune, espace individuel → sa phrase ; reste : le nombre de baux, séjours et visites en cours, la mention dans le courriel de confirmation, et les avis au personnel restant, aux bailleurs, aux locataires et aux clients à l'exécution

## Reste à faire

> le nombre de baux, séjours et visites en cours, la mention dans le courriel de confirmation, et les avis au personnel restant, aux bailleurs, aux locataires et aux clients à l'exécution

## Contrat de données

`GET /api/auth/me/deletion-request/closing-agencies`, pour soi seul, rend `data: [{ id, name, kind }]`.

## Direction UX / Artistique

Une phrase sobre par agence, dans la couleur de l'alerte, visible aux deux étapes du dialogue.

## Contraintes strictes (métier)

- L'annonce lit la règle de l'exécution, elle ne la recopie pas.
- Une lecture en échec n'affiche rien et ne retient pas la suppression, qui est un droit.

## Delta à produire

- [x] `ErasedAgencyAdmin::closing()`, sur `plan()` et la condition de statut de l'exécution.
- [x] Route et `AccountDeletionController::closingAgencies()`.
- [x] Phrases du dialogue, `fr` et `en`, le texte français en `wo`.
- [x] Tests dans `EffacementAdminDAgenceTest`, `AccountDeletionSection.test.tsx` et `account-deletion.test.ts`.

## Critères d'acceptation

- [x] AC1 — Seul administrateur sans autre personnel, avec ou sans bailleur : l'agence est annoncée, et l'exécution la ferme.
- [x] AC2 — Un autre administrateur actif : rien.
- [x] AC3 — Espace individuel : sa propre phrase.
- [x] AC4 — Agence suspendue ou déjà `inactive` : rien.
- [x] AC5 — Lecture en échec : rien, le parcours reste ouvert.

## Hors périmètre

- Ce que retient ou non l'effacement (P318.01 à P318.04, à valider).
- L'effacement demandé par un opérateur depuis la console.

## Notes d'implémentation

- Hypothèse : une agence en succession (du personnel, aucun autre administrateur) n'est pas annoncée. Son obligation refuse la demande, donc rien ne ferme tant qu'elle est due.
- Route à part de `GET /me/deletion-request` : le layout de l'application relit celle-ci à chaque rendu complet.
- Ablations : condition de statut retirée → AC4 rouge ; succession comptée → test « ne ferme rien » rouge ; phrases retirées du dialogue → AC1 et AC3 rouges au front.
