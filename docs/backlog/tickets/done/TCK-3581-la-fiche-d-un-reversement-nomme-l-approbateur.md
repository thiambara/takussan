---
id: TCK-3581
title: "La fiche d'un reversement nomme l'approbateur et dit qui n'est plus membre"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3451]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#28-payout-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-293--contrôles-à-deux-personnes-quand-lune-des-deux-nest-plus-là"
tags: [api, front, payouts, pistes]
---

## Objectif utilisateur

Le personnel d'une agence lit, sur un reversement, qui l'a préparé, qui l'a approuvé, et si l'un des deux n'est plus dans l'équipe.

## Contexte

Réf : **P293.06** du fichier de pistes. La fiche rendait le préparateur sans rien de son départ, et de l'approbateur seulement son identifiant et la date.

## Décision du porteur

> la fiche rend au seul personnel de l'agence le nom de l'approbateur, et pour le préparateur comme pour l'approbateur « n'est plus membre » quand il est suspendu, retiré ou bloqué, sans dire lequel ; jamais au bailleur ; aucun geste refusé ; tests : personnel et bailleur, membre actif, suspendu, retiré ; spec : ADR-0039 § 4, écrite ou amendée par la session

L'amendement est écrit : ADR-0039, 2026-12-24, point 6.

## Contraintes strictes (métier)

- Rien de neuf pour le bénéficiaire, même s'il est aussi du personnel, ni pour une liste.
- Aucun geste refusé : approuver et payer restent jugés comme avant.
- L'API ne dit pas laquelle des trois situations (suspendu, retiré, bloqué) est en cause.

## Delta à produire

- [x] `GET /api/payouts/{id}` et les réponses de ses gestes : `approver` (`id`, `name`, `no_longer_member`) et `issuer.no_longer_member`, au personnel de l'agence du reversement.
- [x] Fiche : « Approuvé par » et la mention « n'est plus membre de l'agence ».
- [x] Tests : `GestesDuReversementTest`, `PayoutDetailDialog.capacites.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Le personnel lit le nom de l'approbateur ; actif, il n'est accompagné d'aucune mention.
- [x] AC2 — Suspendu, retiré ou bloqué, le préparateur comme l'approbateur sort `no_longer_member: true`, sans autre détail.
- [x] AC3 — Le bailleur payé ne reçoit ni `approver`, ni `no_longer_member`, même s'il est aussi administrateur.
- [x] AC4 — Le reversement préparé par un membre parti s'approuve et se paie comme avant.

## Hors périmètre

- Un compte supprimé : son nom n'est plus rendu, ni ici ni pour le préparateur.

## Notes d'implémentation

- « Plus membre » se lit sur le PERSONNEL (`MembershipCapabilityResolver::aQuitteLePersonnel`), pas sur `isMemberAt` : un agent retiré qui reste bailleur de l'agence y passerait pour présent. Il exige un profil déjà tenu, pour ne pas dire parti un auteur qui n'en a jamais été.
- La réponse du bénéficiaire garde `issuer.id` et `issuer.name`, qu'il lisait déjà.
- Les textes `wo` portent le français (wolof en pause).
- Ablations, au moins un rouge chacune : compte bloqué ignoré, `isMemberAt` au lieu du personnel, profil jamais tenu, profil supprimé non lu, bénéficiaire non exclu, lecteur hors personnel, mention et approbateur retirés de l'écran.
