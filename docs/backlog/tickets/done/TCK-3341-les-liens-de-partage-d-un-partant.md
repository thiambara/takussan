---
id: TCK-3341
title: "La passation compte les liens de partage d'un partant et propose de les révoquer"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3339, TCK-3227]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#règle-5--profil--rôle"
  adr:
    - "docs/adr/0099-le-coffre-suit-la-lecture-et-les-documents-generes-sont-listes-depuis-leur-source.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-275--ce-quun-membre-suspendu-ou-retiré-a-émis-et-qui-vit-après-lui"
tags: [api, web, documents, equipe, securite, pistes]
---

## Objectif utilisateur

Au départ d'un membre, l'agence sait combien de ses liens publics ouvrent encore ses pièces, et peut les fermer d'un geste.

## Contexte

Réf : **P275.07** du fichier de pistes. Un lien de partage survit au retrait de son auteur (décidé, TCK-3227), sans borne de durée, et ne se liste que pièce par pièce : ni le retrait ni l'inventaire du partant ne les comptaient. Critère accordé : V7 (ADR-0099 amendé).

## Décision du porteur

> la passation d'un partant montre, à part du portefeuille, le nombre de liens de partage encore ouverts qu'il a créés sur les pièces de l'agence, avec une case « Révoquer ces liens » (`en` : « Revoke these links », texte français en `wo`), décochée par défaut ; ce compte ne bloque pas le retrait et n'entre pas dans `AgentPortfolio::TRANSFERABLE` ; la révocation passe par le service existant, lien par lien, avec son journal ; aucune borne neuve sur la durée d'un lien ; tests : compte juste, cochée → 410, décochée → 200, liens d'un autre membre intacts ; spec : ADR-0099, amendée par la session

## Hypothèses (mode sans humain)

- « Pièces de l'agence » : le porteur de la pièce est à l'agence (`AuteurDuDocument::agenceDu()`, la règle que lit déjà l'ouverture d'un lien).
- « Encore ouvert » : ce que `GET /api/share/{token}` servirait, donc ni révoqué, ni échu, ni épuisé, pièce et porteur en place.
- La révocation est portée par `team.remove`, comme le retrait : ces liens sont à l'agence.
- `DocumentShareLinkService::revoke()` n'écrit aucun journal : la passation en écrit une entrée par lien, sans le jeton.
- Un partant qui reste bailleur de l'agence voit aussi comptés les liens qu'il a créés sur les pièces de son bien.

## Delta à produire

- [x] `DocumentShareLink::scopeOuvert()`, lu aussi par la liste des liens d'une pièce.
- [x] `TracesDuPartant` : `open_share_links` dans `data.traces` du portefeuille ; `revoke_share_links` au retrait et à la passation, événement `share_link_revoked`.
- [x] `ResteDuPartant` : le compte et la case « Révoquer ces liens », décochée ; clés `agentCrm.handover.traces.shareLinks`, `revokeShareLinks` et `share_link_revoked` (texte français en `wo`).

## Critères d'acceptation

- [x] AC1 — Le compte ne retient que les liens ouverts du partant sur les pièces de l'agence, hors du portefeuille et de `AgentPortfolio::TRANSFERABLE`.
- [x] AC2 — Case cochée : 410 `share_link.revoked` sur chacun, une entrée de journal par lien ; ceux d'un collègue et d'une autre agence s'ouvrent encore.
- [x] AC3 — Case décochée, ou demandée par l'URL seule : le retrait passe, le lien rend 200.

## Hors périmètre

- Aucune borne neuve sur la durée d'un lien : décision du porteur.

## Notes d'implémentation

- Rouge avant correctif : 4 cas sur 5 (le cinquième garde l'URL). Ablations : portée d'agence → 2 rouges ; case ignorée par l'API → 2 ; case non transmise par l'écran → 2.
