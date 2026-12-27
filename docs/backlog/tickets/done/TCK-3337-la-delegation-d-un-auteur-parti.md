---
id: TCK-3337
title: "Le retrait révoque les délégations accordées par le membre, la suspension les montre sans effet"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3335, TCK-2172]
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models:
    - "docs/models-spec.md#règle-5--profil--rôle"
  adr:
    - "docs/adr/0035-l-absence-est-une-delegation-qui-n-accorde-rien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-275--ce-quun-membre-suspendu-ou-retiré-a-émis-et-qui-vit-après-lui"
tags: [api, web, delegations, equipe, pistes]
---

## Objectif utilisateur

Une agence ne lit plus « Active » sur une délégation que le départ ou la suspension de son auteur a vidée, et personne n'est averti d'un rôle qu'il n'a pas.

## Contexte

Réf : **P275.03** du fichier de pistes. Le retrait révoquait les délégations dont le membre est bénéficiaire ou absent, jamais celles qu'il a accordées. Une délégation programmée s'activait après la suspension de son auteur et s'annonçait à un bénéficiaire qui n'en tirait rien. Critères accordés : V7, V2.

## Décision du porteur

> au retrait, les délégations de rôle, programmées ou actives, que le membre a accordées dans l'agence sont révoquées, délégation liée à une absence comprise, et il n'en est pas averti ; le bénéficiaire l'est ; les absences qu'il a déclarées restent ; à la suspension rien n'est révoqué : la délégation est rendue et montrée sans effet, aucun avis d'activation ne part, et elle reprend à la réactivation ; texte, en `fr` : « Sans effet : son auteur est suspendu. », en `en` : « No effect: the person who granted it is suspended. », texte français en `wo` ; tests : auteur retiré, suspendu, réactivé × délégation active, programmée ; à livrer avec P275.04 ; spec : ADR-0035, amendée par la session

## Hypothèses (mode sans humain)

- La méthode est commune au retrait et à l'effacement d'un compte (TCK-2172) : la règle vaut pour les deux.
- Une délégation programmée garde son badge « Programmée », le texte s'y ajoute ; sur une active, le texte remplace « Active ».
- Une délégation activée pendant la suspension n'est pas annoncée après coup, à la réactivation.

## Delta à produire

- [x] `AgencyMemberRemovalService::dropDelegationsAndMarks()` révoque aussi les délégations de rôle accordées par le membre ; les absences qu'il a déclarées restent.
- [x] `NotifyDelegationRevoked` n'écrit plus au délégant qui n'a plus de profil d'agent ou d'admin dans l'agence ; `NotifyDelegationActivated` se tait tant que l'auteur n'est pas en poste.
- [x] `RoleDelegationResource.author_suspended`, sans requête par ligne.
- [x] `RoleDelegationsSection` : « Sans effet : son auteur est suspendu. », révocation toujours offerte ; clé `admin.roles.role_delegations.author_suspended` (texte français en `wo`).

## Critères d'acceptation

- [x] AC1 — Auteur retiré, délégation active ou programmée : révoquée, bénéficiaire averti, ancien membre non averti ; celles d'un collègue et d'une autre agence intactes.
- [x] AC2 — Délégation liée à une absence révoquée, absence déclarée conservée.
- [x] AC3 — Auteur suspendu : rien n'est révoqué, l'API rend `author_suspended: true`, aucun avis d'activation ; réactivé : la délégation reprend.

## Hors périmètre

- Les délégations d'un membre retiré avant ce ticket restent `active` jusqu'à leur fin ou leur révocation à la main : les reprendre serait une reprise de données (V4).

## Notes d'implémentation

- Rouge avant correctif : 5 cas sur 7 (les deux autres sont le témoin et le compte de requêtes). Ablations : absences exemptées → 1 rouge ; garde de l'avis au délégant → 2 ; garde de l'avis d'activation → 1 ; lecture de `author_suspended` au front → 1.
- Les décors de notification prêtaient un délégant étranger à l'agence : `RoleDelegationFactory::parUnAdmin()` lui donne son profil. `RoleDelegationFinInclusiveTest` : un admin avec profil doit porter la 2FA pour déléguer.
