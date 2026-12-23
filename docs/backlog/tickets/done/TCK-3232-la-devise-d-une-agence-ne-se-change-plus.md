---
id: TCK-3232
title: "La devise d'une agence ne se change plus"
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
    - "docs/features.md#28-internationalisation--préférences"
  models:
    - "docs/models-spec.md#2-agency"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-268--sommes-dargent-qui-ignorent-la-devise"
tags: [back, front, argent, pistes, adr-0039]
---

## Objectif utilisateur

Ne plus pouvoir, d'un choix dans la fiche de l'agence, rendre illisibles ses relevés et impossibles ses reversements.

## Contexte

Réf : **P268.04** du fichier de pistes.

`PATCH /api/agencies/{id}` acceptait EUR ou USD malgré des loyers en francs : relevés et reversements rendaient alors 422
`payout.mixed_currencies`, et la synthèse affichait 600 000 F comme 600 000 €. La phrase de l'écran promettait le contraire.
`docs/features.md` et l'ADR-0039 portent déjà la règle.

## Décision du porteur

> tant que les biens se publient en francs CFA, la devise d'une agence ne se change plus : `PATCH` vers une autre devise → 422 `agency.currency_locked`, la même valeur renvoyée passe ; la fiche montre la devise sans la proposer au choix, et la phrase « Le changement de devise ne s'applique qu'aux nouveaux biens… » disparaît ; message, en `fr` : « La devise de l'agence ne peut pas être changée. », en `en` : « The agency's currency cannot be changed. », et le texte français en `wo` ; tests : avec et sans pièce d'argent → refus, relevé toujours lisible ; spec : `docs/features.md` et ADR-0039, amendée par la session

## Contraintes strictes (métier)

- Refus entier : rien d'autre de la requête n'est enregistré, seuil d'approbation compris.
- La devise courante renvoyée passe, même retirée de `currency.supported`.

## Delta à produire

- [x] `AgencyController::update` : 422 `agency.currency_locked`, avant toute écriture ; `AgencyUpdateRequest` admet la devise courante ; message en `fr`, `en`, `wo` (texte français).
- [x] `SectionFacturation` : la devise en lecture ; le champ quitte le formulaire et son schéma, quatre clés i18n sans lecteur retirées.
- [x] `AgencyCurrencyUpdateTest` : les deux tests qui gardaient l'ancienne règle (TCK-084) remplacés ; `FicheDeLAgence.facturation.test.tsx` et `admin-schemas.test.ts` adaptés.

## Critères d'acceptation

- [x] AC1 — Autre devise, sans pièce d'argent → 422 `agency.currency_locked`, rien d'enregistré.
- [x] AC2 — Autre devise, loyer encaissé → même refus, relevé inchangé et lisible.
- [x] AC3 — Même devise → 200.
- [x] AC4 — La fiche montre la devise de l'agence, sans liste ni phrase sur son changement.

## Hors périmètre

- Un bail dans une autre devise : P268.03.
- La devise choisie à la création d'une agence (assistant, console).

## Notes d'implémentation

- Une devise hors de `currency.supported` reste refusée par la validation (422 sur `currency`), avant le code `agency.currency_locked`.
- Une agence déjà en euros ne revient pas en francs par l'API : la décision ne prévoit pas d'exception.
- Deux ablations rougissent : la garde du contrôleur (3 tests), la devise courante admise par la règle (1 test).
- Huit gardes du dépôt lisent `AgencyUpdateRequest::rules()` sans route : la devise courante s'y lit avec `?->`.
