---
id: TCK-3664
title: "La fiche publique d'un agent n'affiche plus un quartier fusionné, refusé ou proposé par un autre"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#35-agentprofile-"
    - "docs/models-spec.md#91-geoneighborhood-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-312--nom-de-lieu-saisi-ou-collecté-rattaché-après-un-renommage-ou-une-fusion"
tags: [back, annuaire, agents, geo, pistes]
---

## Objectif utilisateur

Le visiteur lit sur la fiche d'un agent les quartiers qui existent aujourd'hui, chacun une fois.

## Contexte

Réf : **P312.07** du fichier de pistes. Les quartiers couverts sont des identifiants rangés dans `agent_profiles.neighborhood_ids`, nommés sans regarder la fusion ni le statut, et la règle d'écriture n'exigeait que l'existence. ADR-0062 § 5 réserve les listes publiques aux quartiers approuvés.

## Contraintes strictes (métier)

- Au public : la cible d'une fusion, une fois ; approuvés seulement.
- À l'écran de profil : la même forme, plus les propositions de l'agent. Sans elles, enregistrer ses langues les effacerait ; avec un ancien quartier, l'enregistrement serait refusé.
- À l'écriture : la règle d'une adresse (`GeoAddressRules::designable()`, TCK-3656).

## Delta à produire

- [x] `App\Services\Geo\QuartiersCanoniques` : la forme canonique d'une liste d'identifiants, en une requête.
- [x] `AgentDirectoryFacts` et `ProfileResource` la rendent ; `PATCH /api/me/agent-profiles/{id}/directory` la range.
- [x] `UpdateDirectoryAgentProfileRequest` refuse la proposition d'un tiers et un quartier refusé.

## Critères d'acceptation

- [x] AC1 — « Point E » et « Fann » couverts, puis fusionnés, avec un refusé et une proposition : la fiche et l'annuaire rendent « Fann » une fois.
- [x] AC2 — Ce que `GET /api/me/profiles` rend se renvoie tel quel avec les langues : 200.
- [x] AC3 — Proposition d'un tiers ou quartier refusé : 422 sur `neighborhood_ids.0`.
- [x] AC4 — Source et cible envoyées ensemble : la cible, une fois.

## Hors périmètre

- Les listes déjà rangées ne sont pas réécrites : elles se lisent sous leur forme canonique, et se rangent au prochain enregistrement.

## Notes d'implémentation

- Ablations : cible, statut, propositions de l'agent, règle d'écriture, rangement → 1 rouge chacune.
