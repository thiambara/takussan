---
id: TCK-3441
title: "L'avis d'expiration des crédits, le menu « Crédits » et le solde suivent la capacité boost.spend"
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
  models:
    - "docs/models-spec.md#crédits-despace-et-boost--tck-633-adr-0061"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [credits, roles, navigation, back, front, pistes]
---

## Objectif utilisateur

Le membre qui peut dépenser les crédits de l'agence est prévenu de leur expiration et trouve la page « Crédits » ; celui qui ne le peut pas n'est plus envoyé vers une page fermée.

## Contexte

Réf : **P291.06** du fichier de pistes. L'avis partait à tous les administrateurs et le menu suivait leur rôle, alors que l'API juge `boost.spend`.

**Décision du porteur (déléguée)** : « l'avis « Des crédits expirent bientôt », l'entrée « Crédits » du menu et le solde affiché suivent la capacité `boost.spend`, et non le rôle d'administrateur : l'avis part aux membres actifs et joignables de l'agence qui la tiennent, délégations comprises, et aux administrateurs, comme aujourd'hui, si personne ne la tient ; le menu de `/app`, le menu du compte et la barre du site public montrent « Crédits » et le solde à qui la tient, et à lui seul, les capacités n'étant lues que pour le personnel d'une agence ; la page refusée titre « Cette page est réservée aux membres qui peuvent dépenser les crédits de l'espace » ; aucune autorisation de l'API ne change »

## Contrat de données

- `GET /api/me/capabilities`, déjà lue par le menu de `/app` : aucune route neuve.
- `GET /api/credits` et `GET /api/credits/balance` : autorisations inchangées.

## Contraintes strictes (métier)

- Aucune autorisation de l'API ne change.
- Les capacités ne se lisent que pour le personnel d'une agence ; tant qu'elles ne sont pas lues, ni entrée ni solde.

## Delta à produire

- [x] `CreditExpiryNotifier` : destinataires jugés par `boost.spend`, délégations comprises, repli sur les administrateurs.
- [x] Menu de `/app`, menu du compte, barre du site public : « Crédits » et le solde jugés par la capacité.
- [x] Titre de la page refusée, en `fr`, `en`, et le texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Un agent qui tient `boost.spend` est prévenu ; un administrateur qui ne la tient pas ne l'est pas.
- [x] AC2 — Un délégué du rôle d'administrateur est prévenu avec l'administrateur.
- [x] AC3 — Si personne de joignable ne tient la capacité, les administrateurs sont prévenus.
- [x] AC4 — Le menu et le solde suivent la capacité, dans `/app` et sur le site public.
- [x] AC5 — La page refusée porte le nouveau titre.

## Hors périmètre

- Le verrou d'une agence suspendue (P291.01) : le menu y suit le refus actuel de l'API.

## Notes d'implémentation

- L'entrée suit la règle des pages d'agence (`ouvreLesPagesDAgence`) : les capacités lues sont celles de l'espace entier, donc sous un persona agent ou bailleur dont l'espace a aussi un profil d'admin, « Crédits » reste sous « Aussi administrateur ». L'agent seul la trouve sous « Plus ».
- La barre du site public n'a pas le contexte du menu : `useVoitLePortefeuille` y relit `GET /api/me/capabilities`, sous la même clé de cache que le menu.
- Un détenteur bloqué ne compte pas : s'il est seul à tenir la capacité, les administrateurs sont prévenus.
- Ablation : prémisse reproduite avant correctif, 2 rouges sur 3 dans `CreditExpiryNotifierTest` ; règle du front ramenée au rôle → 9 rouges dans 5 fichiers. Repli sur les administrateurs retiré → 1 rouge.
