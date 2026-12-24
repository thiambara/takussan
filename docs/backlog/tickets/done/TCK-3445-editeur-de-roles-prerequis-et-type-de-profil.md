---
id: TCK-3445
title: "L'éditeur de rôles dit ce qu'une capacité demande, et celles sans effet pour ce type de rôle"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models: []
  adr:
    - "docs/adr/0003-capacites-enum-code-defined.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [roles, capacites, back, front, pistes]
---

## Objectif utilisateur

L'administrateur qui compose un rôle voit, à côté de la case, qu'une capacité en demande une autre ou n'agit pas pour ce type de profil.

## Contexte

Réf : **P291.08** du fichier de pistes. La matrice ne connaissait ni le type de profil du rôle, ni les prérequis.

**Décision du porteur (déléguée)** : « l'éditeur de rôles dit les deux limites d'une capacité, sans changer aucun droit ; (1) une capacité qui en demande une autre (`payouts.approve` → `payouts.create`, `leases.rent_review_force` → `leases.rent_review`, `roles.edit_custom` et `roles.delete_custom` → `team.assign_role`) reste cochable, avec « Demande aussi : <libellé> » tant que l'autre n'est pas cochée ; la ligne des deux `roles.*` se retire si P273.06 ouvre la page à ces capacités ; (2) une capacité sans effet pour le type de profil du rôle suit TCK-2676 : case désactivée, raison à côté, hors du compte, et gardée dans la valeur envoyée si elle est déjà accordée ; `GET /api/capabilities` sert en plus, pour chaque capacité, ses prérequis et les types de profil où elle agit, en codes, le front écrivant les phrases ; l'implémenteur relève d'abord, policy par policy, les capacités sans effet par type de profil, et n'y met que ce qu'un test prouve ; garde : un test compare ce catalogue aux policies ; ADR-0003 amendé »

## Contrat de données

- `GET /api/capabilities` : `data.effects`, une ligne par capacité, `{capability, requires: [codes], effective_for: [types de profil]}`. Les clés existantes ne bougent pas.

## Contraintes strictes (métier)

- Aucun droit ne change : le résolveur et les policies restent seuls juges.
- L'API sert des codes, le front écrit les phrases.

## Delta d'implémentation

- [x] `CapabilityEffects` : prérequis et capacités sans effet par type, relevés policy par policy.
- [x] `CapabilityMatrix` : case désactivée et raison pour ce type de rôle ; « Demande aussi : … ».

## Critères d'acceptation

- [x] AC1 — Le catalogue servi égale ce que rendent les policies, pour chacun des quatre types.
- [x] AC2 — Chaque prérequis annoncé est exigé par son geste.
- [x] AC3 — Une capacité sans effet pour ce type est désactivée, expliquée, hors du compte, gardée si elle est accordée.
- [x] AC4 — Un prérequis manquant se dit sans fermer la case, et se tait une fois coché.

## Hors périmètre

- L'ouverture de la page des rôles aux capacités `roles.*` (P273.06) : si elle se fait, leurs deux lignes de prérequis se retirent.

## Notes d'implémentation

- Relevé, pour un membre qui n'a que ce profil : agent, `payments.reconcile` ; administrateur, aucune ; bailleur, 20 gestes du personnel ; prestataire, 33 capacités. La liste fait foi dans `CapabilityEffects`.
- Le relevé par lecture se trompait deux fois pour le bailleur : `team.suspend` lui ouvre la liste de l'équipe, `maintenance.assign` le carnet des prestataires. « Toutes sauf elle » ne le voit pas, une autre capacité ouvrant le même geste : le test ajoute aussi la capacité à un rôle vide.
- Un prérequis sans effet pour ce type n'est pas demandé : le bailleur force la révision de SON bail sans `leases.rent_review`.
- Les capacités s'additionnent d'un profil à l'autre : « sans effet » se dit d'un membre qui n'a que ce profil.
- Ablation : catalogue faussé pour l'agent → 1 rouge ; type non transmis par l'éditeur, valeur non conservée, prérequis non attribuable → 3 rouges.
