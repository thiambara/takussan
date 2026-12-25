---
id: TCK-3727
title: "Le dernier membre qui gère les rôles ne se retire, ne se suspend ni ne se rétrograde"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3719, TCK-3721]
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-313--dernier-administrateur-dune-agence-compté-sans-lire-sil-peut-agir"
tags: [back, i18n, agency, roles, team, pistes]
---

## Objectif utilisateur

Une agence garde toujours quelqu'un qui peut attribuer les rôles, quelle que soit la façon dont un membre la quitte.

## Contexte

Réf : **P313.08** du fichier de pistes. La règle de TCK-279 et TCK-3437 n'était lue que par la réaffectation et l'édition d'un rôle : les trois sorties du personnel l'ignoraient. Elle est écrite à l'ADR-0031, amendement du 2026-12-25, point 6.

## Décision du porteur

> le retrait, la suspension et la rétrogradation du dernier membre qui tient `team.assign_role` sont refusés, sauf quand l'administrateur principal peut ouvrir une session ; même définition que P313.01 et refus codé ; tests : les trois gestes, avec et sans administrateur principal joignable ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0031 § 3, amendée par la session

## Delta à produire

- [x] `MembresJoignables::refuserLeDernierGestionnaire()`, lu par `AgencyMemberRemovalService`, `TeamMemberSuspensionService` et `ChangementDeRole`, sous le verrou de l'agence.
- [x] `AgencyRoleService::adminsInControl()` lit la même définition de qui gère les rôles.
- [x] Refus 422 `team.last_role_manager`, textes en `fr` et `en`, texte français en `wo`.
- [x] Tests dans `DernierMembreJoignableTest`.

## Critères d'acceptation

- [x] AC1 — Administrateur principal bloqué, un seul membre tient `team.assign_role` : son retrait, sa suspension et sa rétrogradation rendent 422 `team.last_role_manager`, et il garde la capacité.
- [x] AC2 — Administrateur principal joignable, même sans la capacité : les trois gestes passent.
- [x] AC3 — Un autre membre joignable tient la capacité, un agent compris : les trois gestes passent ; son compte bloqué, ils sont refusés.
- [x] AC4 — Un membre qui ne gère pas les rôles se suspend, se réactive et se retire comme avant.

## Hors périmètre

- Une délégation de rôle ne compte pas comme une capacité qui reste : elle finit avec son auteur.
- La réaffectation et l'édition d'un rôle comptent toujours les seuls administrateurs (TCK-279).

## Notes d'implémentation

- Hypothèse : « membre » se lit comme le fait `canActAt` : agent, administrateur ou bailleur dont le rôle porte la capacité.
- La rétrogradation du dernier gestionnaire n'est atteignable que par un membre qui tient la capacité d'une délégation, puisque nul ne change son propre rôle : c'est la fixture du test.
- La suspension prend désormais le verrou de l'agence, en tête de transaction, comme le changement de rôle. La course à deux connexions n'est pas jouée.
- Ablations : chacun des trois appels retiré, 2 rouges ; exception de l'administrateur principal retirée, 3 rouges ; administrateurs seuls comptés, 3 rouges.
