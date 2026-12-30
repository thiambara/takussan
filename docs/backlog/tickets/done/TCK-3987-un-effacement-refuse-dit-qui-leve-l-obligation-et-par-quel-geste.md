---
id: TCK-3987
title: "Un effacement refusé dans la console dit l'agence, le rôle du compte et le geste qui lève chaque obligation"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-345--effacement-décidé-par-la-plateforme-sur-un-compte-qui-ne-peut-plus-agir"
tags: [api, front, rgpd, console, pistes]
---

## Objectif utilisateur

L'opérateur dont l'effacement est refusé sait qui peut débloquer la situation, et ouvre la fiche de l'agence en cause.

## Contexte

Réf : **P345.05** du fichier de pistes. Le dialogue listait des libellés nus (« Bail actif LS-… à terminer. »), écrits pour la personne, sans agence, ni rôle, ni issue. Le geste « Nommer un administrateur » existait sur la fiche de l'agence, sans que le refus en parle.

## Décision du porteur

> dans la console, chaque obligation d'un effacement refusé dit l'agence en cause, le rôle du compte (locataire, bailleur, administrateur) et qui peut agir par quel geste, rendus en codes par l'API et traduits par le front ; un lien mène à la fiche de l'agence, et « Nommer un administrateur » y est proposé quand l'agence est active et n'en a plus de joignable ; le message général cite aussi les reversements ; la personne qui demande elle-même son effacement garde ses libellés actuels ; aucune obligation n'est ajoutée ni retirée, et l'opérateur n'ouvre rien de plus qu'aujourd'hui ; tests : seul administrateur bloqué et reversement dû → le dialogue mène à la fiche de l'agence et nomme le geste ; bail → agence et rôle affichés, aucun lien vers le bail ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Aucune obligation n'est ajoutée ni retirée.
- La personne qui demande elle-même son effacement reçoit les mêmes clés et les mêmes libellés qu'avant.
- L'opérateur n'ouvre rien de plus : aucun lien vers un bail ou un reversement.

## Delta à produire

- [x] `AccountDeletionService::obligationsPourLaConsole()` et `IssueDesObligations` : `role`, `gesture` et `agency {id, name, needs_administrator}` sur chaque obligation du 422 de `POST /api/admin/users/{user}/erase`.
- [x] `needs_administrator` suit les conditions de `NominationDAdministrateur` : agence active, qui peut former une équipe, sans administrateur joignable.
- [x] Le message général cite aussi les reversements (`fr`, `en`).
- [x] `ObligationsOuvertes`, sorti de `ConfirmActionDialog` : rôle, lien vers la fiche de l'agence, geste, « nommer un administrateur ».

## Critères d'acceptation

- [x] AC1 — Seul administrateur bloqué et reversement dû → le dialogue nomme le geste et mène à la fiche de l'agence.
- [x] AC2 — Bail → agence et rôle affichés, aucun lien vers le bail.
- [x] AC3 — Demande de la personne → `type`, `id`, `reference`, `label`, rien de plus.

## Hors périmètre

- Le message général en wolof n'est pas réécrit (wolof en pause) : il ne cite pas encore les reversements.

## Notes d'implémentation

- Un code de rôle ou de geste que le front ne connaît pas se tait : le libellé de l'obligation suffit.
- Un client de réservation ou de facture sans bail porte le rôle `customer`, en plus des trois que cite la décision.
- Ablation front : sans la phrase sur l'administrateur, 1 rouge.
