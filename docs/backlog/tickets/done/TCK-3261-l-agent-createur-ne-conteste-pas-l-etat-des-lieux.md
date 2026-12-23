---
id: TCK-3261
title: "L'agent qui a saisi le bien ne conteste pas l'état des lieux au nom du bailleur"
status: done
phase: P1
family: back
estimate: XS
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
  models:
    - "docs/models-spec.md#24-inventory-"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
    - "docs/adr/0098-le-locataire-signe-l-etat-des-lieux-sur-place-par-code-sms.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-273--écrire-sans-pouvoir-lire--gestes-plus-larges-que-view"
tags: [back, etats-des-lieux, autorisation, pistes]
---

## Objectif utilisateur

Seuls le locataire et le bailleur contestent un état des lieux : un agent, en poste ou parti, ne le fait pas à leur place.

## Contexte

Réf : **P273.03** du fichier de pistes. `InventoryPolicy::dispute` comparait `leases.landlord_id` à l'appelant. Cette
colonne recopie le créateur du bien, souvent l'agent qui l'a saisi. La signature a eu le même défaut (TCK-2803).

## Delta à produire

- [x] `InventoryPolicy::dispute` : la branche du bailleur passe par `BailleurDuBien::est()`, sur l'agence du bail.
- [x] Tests dans `InventoryDisputeAuthorizationTest`.

## Critères d'acceptation

- [x] AC1 — Agent créateur en poste : `abilities.dispute` faux, contestation 403.
- [x] AC2 — Le même, retiré de l'agence : 403, l'état des lieux ne bouge pas.
- [x] AC3 — Locataire, bailleur, bailleur bloqué et bailleur d'un bail sans agence : 200, comme avant.

## Reste à faire

- Le sort du bailleur bloqué dans l'agence, qui conteste encore : au porteur.

## Notes d'implémentation

- Le bailleur dont le profil a été retiré de l'agence perd aussi le geste : c'est la règle de `BailleurDuBien`, la même que
  pour la signature et la lecture du bail.
- Deux ablations rouges : sans l'agence du bail (l'agent conteste), sans la branche (le bailleur ne conteste plus).
