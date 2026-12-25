---
id: TCK-3719
title: "Le dernier administrateur joignable ne se retire ni ne se rétrograde"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-313--dernier-administrateur-dune-agence-compté-sans-lire-sil-peut-agir"
tags: [back, agency, team, pistes]
---

## Objectif utilisateur

Une agence garde toujours un administrateur qui peut ouvrir une session, même quand la plateforme a bloqué l'autre.

## Contexte

Réf : **P313.01** du fichier de pistes. Le retrait et la rétrogradation comptaient tout profil d'administrateur non supprimé, suspendu ou au compte bloqué compris. La règle est écrite à l'ADR-0031, amendement du 2026-12-25, point 6.

## Décision du porteur

> un administrateur ne compte parmi ceux qui restent que si son profil est actif et que son compte passe `User::canOpenSession()` (un compte `inactive` compte, comme en P293.01) ; une seule définition, partagée avec P313.03 et P313.07, dans `ChangementDeRole` et le retrait ; tests : l'autre administrateur bloqué par la plateforme → retrait et rétrogradation du dernier joignable refusés ; spec : ADR-0031 § 3, amendée par la session

## Delta à produire

- [x] `MembresJoignables` : la définition unique (profil actif, compte qui passe `User::canOpenSession()`), et `User::scopeQuiPeutOuvrirUneSession()`, la même règle en SQL.
- [x] `AgencyMemberRemovalService` et `ChangementDeRole` comptent par elle, sous le verrou de l'agence.
- [x] Tests : `DernierMembreJoignableTest`.

## Critères d'acceptation

- [x] AC1 — Administrateur principal bloqué par la plateforme, un troisième administrateur suspendu : le retrait du dernier joignable rend 422 `agency_member.cannot_remove_last_admin`.
- [x] AC2 — Même refus, `user.role_last_admin`, pour sa rétrogradation par les deux routes.
- [x] AC3 — Un autre administrateur au compte `inactive` suffit : le retrait passe.

## Hors périmètre

- Le blocage du seul administrateur par la plateforme, voulu (ADR-0048, amendement du 2026-10-25).
- Un administrateur dont l'effacement est demandé compte encore (reste de P313.04).

## Notes d'implémentation

- Le retrait verrouille désormais l'agence, après le bien et le membre, au lieu des profils des autres administrateurs : il se sérialise ainsi avec `ChangementDeRole` et `AgencyRoleService`. `for no key update`, pour ne pas heurter la clé étrangère du journal. La course à deux connexions n'est pas jouée.
- Ablations : sans le filtre de profil actif, 1 rouge ; sans celui du compte, 4 rouges.
- `test_la_portee_sql_suit_can_open_session` garde l'accord entre la règle PHP et la règle SQL, pour chaque `UserStatus`.
