---
id: TCK-3503
title: "Une agence suspendue lit encore ses reversements, rôles, dossier, relevés, tableau de bord et crédits"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [back, front, autorisation, suspension, pistes, adr-0048]
---

## Objectif utilisateur

L'équipe d'une agence suspendue relit ses chiffres et son dossier, au lieu d'une liste vide qui dit « aucun reversement ».

## Contexte

Réf : **P291.01** du fichier de pistes, `validé`. Critères accordés : V6 (la forme du résolveur, ADR-0048 § 4) et V2 (des lectures refusées s'ouvrent). ADR-0048, amendement du 2026-12-24, déjà écrit par la session.

## Décision du porteur

> une demande de capacité « en lecture », que le verrou de suspension ne ferme pas, employée par les seules lectures citées : reversements et leur export, rôles, dossier, relevés bancaires, tableau de bord, crédits ; l'accès aux pages est jugé de même ; ces capacités n'entrent pas dans `KEPT_WHEN_SUSPENDED`, et toute écriture reste refusée ; tests : chaque lecture identique avant et après suspension, chaque geste → 423 ou 403 ; spec : ADR-0048 § 4, écrite ou amendée par la session

## Contrat de données

- `GET /api/me/capabilities` : `reading_capabilities` en plus de `capabilities`. Les deux sont égales hors d'une agence suspendue.
- Lectures nommées : même réponse avant et après la suspension.

## Delta à produire

- [x] `MembershipCapabilityResolver::allowsReading`, `User::canReadAt`, délégations comprises ; `KEPT_WHEN_SUSPENDED` inchangée.
- [x] Lectures nommées jugées par elle ; les gestes qui partageaient l'ability de lecture passent sur celle du geste.
- [x] Front : page des relevés, « Rapports », « Crédits » et la portée de l'export des reversements lisent `reading_capabilities`.
- [x] Garde : recensement des appelants de `canReadAt`.

## Critères d'acceptation

- [x] AC1 — Administrateur au rôle système : chaque lecture nommée rend la même réponse avant et après la suspension.
- [x] AC2 — Agent sans la capacité : refusé avant, refusé après.
- [x] AC3 — Chaque geste des mêmes capacités rend 423, et la règle elle-même refuse sans le middleware.
- [x] AC4 — La page des relevés s'ouvre ; le journal d'audit, que l'ADR ne nomme pas, reste fermé.

## Reste à faire

- Ouvrir aux administrateurs d'une agence suspendue les pages `/app/agency/roles` et `/app/agency/kyc`, dont l'API laisse déjà passer les lectures : `enLecture: true` sur leurs deux lignes de `pages-admin.ts`, et la même exigence dans `EXIGENCES` de `scripts/check-notification-target-audience.mjs`, garde fermée à l'implémenteur (V9).

## Hors périmètre

- Les autres lectures gardées par une capacité de geste (journal d'audit, facturation de l'agence, relevé de gérance, factures des prestataires, équipe par capacité seule) : la décision ferme la liste.
- Retirer les boutons d'écriture des écrans que l'administrateur principal ouvrait déjà.

## Notes d'implémentation

- **Ablations** : sans l’exception de lecture dans le résolveur, 3 tests d’`AgencySuspendedWriteLockTest` rougissent ; `BankStatementPolicy::create` jugée « en lecture », 2 rouges (la règle, et le recensement) ; sans `enLecture` dans `pages-admin.ts`, 4 rouges (posé alors sur trois pages).
- Les gestes du rapprochement (lier, écarter, importer, clôturer) partageaient l’ability de lecture : sans les séparer, seul le middleware les aurait fermés.
- `reading_capabilities` ne coûte une seconde passe du résolveur que dans une agence suspendue.
- `reports.view_agency` garde aussi la performance de l’équipe, la balance âgée et les commissions : elles suivent le tableau de bord.
