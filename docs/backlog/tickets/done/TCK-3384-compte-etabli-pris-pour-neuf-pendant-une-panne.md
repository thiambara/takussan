---
id: TCK-3384
title: "Des profils illisibles ne font plus passer un membre d'agence pour un compte neuf"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, resilience, pistes]
---

## Objectif utilisateur

Le membre d'une agence qui se connecte pendant une panne arrive à sa destination, sans qu'on lui propose d'ouvrir un second espace.

## Contexte

Réf : **P286.03** du fichier de pistes. L'orientation et l'assistant de l'hôte lisaient un échec comme « aucun profil ». L'API accepte alors la création : un agent ou un bailleur d'une agence professionnelle repart avec une agence `individual` de plus.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Un compte qui porte un profil d'agence ne voit jamais la question (TCK-493, AC5).
- L'assistant de l'hôte ne duplique pas une agence (TCK-255).
- Sur un échec, l'orientation n'enregistre aucune réponse : la question reviendra.

## Delta à produire

- [x] Orientation : profils illisibles, la destination, sans question.
- [x] Un écran qui ouvre un espace (`pro`, `portes`) ne se reprend alors que s'il se reprendrait pour un compte établi.
- [x] Hôte : l'échec et « Réessayer » (`profilsIllisibles`, TCK-3380), jamais l'assistant.

## Critères d'acceptation

- [x] AC1 — Orientation, profils en 500 et aucune réponse écrite, avec ou sans `?etape=pro` : `/app`.
- [x] AC2 — Un parcours professionnel déjà commencé garde son écran ; celui du chercheur aussi.
- [x] AC3 — Hôte, profils en 500 : ni assistant ni redirection, une alerte et « Réessayer ».

## Hors périmètre

- La règle de l'API, qui accepte cette création pour un agent ou un bailleur en poste.

## Notes d'implémentation

- La reprise (`?etape=`) était un second passage, absent de la piste : réponse `search` et `?etape=pro` ouvraient l'écran du professionnel dès que les profils manquaient.
- Un compte neuf qui arrive par la porte pro du site pendant une panne va aussi à `/app` : rien ne le distingue d'un compte établi.
- Ablation des deux pages : cinq cas rouges sur dix-neuf.
