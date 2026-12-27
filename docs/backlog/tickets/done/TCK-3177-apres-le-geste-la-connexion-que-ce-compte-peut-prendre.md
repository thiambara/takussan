---
id: TCK-3177
title: "Après le geste d'un lien, la page n'offre que la connexion que ce compte peut prendre"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3113]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#136-actionlink-"
    - "docs/models-spec.md#1-user"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-253--pont-whatsapp-et-sms-et-liens-daction"
tags: [api, web, liens-d-action, connexion, pistes, adr-0132]
---

## Contexte

Réf : **P253.12** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2 (la sortie d'un compte sans adresse électronique).

Après le geste, « Créer mon mot de passe » menait à un écran qui exige une adresse électronique. Le compte né de
l'accord d'une fiche n'en a pas. Les autres points de l'entrée ont été livrés par TCK-3113.

## Décision du porteur

le reste de TCK-3113 : après le geste d'un lien, « Créer mon mot de passe » ne s'offre qu'à un compte qui a une adresse électronique ; les autres se voient offrir la connexion par numéro si `phone_login` est ouvert, et rien sinon ; test : les trois cas

## Delta à produire

- [x] `POST /api/a/{token}` rend `sign_in` : `password`, `phone` ou `null`.
- [x] La page offre « Créer mon mot de passe », « Me connecter avec mon numéro » (`/auth/login`), ou rien.
- [x] Tests : `LienDActionTest`, `PageDuLienDAction.tck-2983.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Avec une adresse électronique : « Créer mon mot de passe ».
- [x] AC2 — Sans adresse, `phone_login` ouvert : la connexion par numéro.
- [x] AC3 — Sans adresse, `phone_login` fermé : aucune invitation.

## Hors périmètre

- L'ouverture de `phone_login`, qui reste une décision d'exploitation.

## Notes d'implémentation

- La voie se rend APRÈS le geste seulement : la lecture du lien (`GET`) ne dit rien du compte.
- Les deux textes neufs portent en `wo` le français tel quel.
- Ablations : `password` pour tous 2 rouges ; `phone` sans lire le réglage 1.
