---
id: TCK-3508
title: "Au retour de Google ou de Facebook, un compte bloqué, une maintenance et un débit dépassé se disent par leur cause"
status: done
phase: P2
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [front, auth, oauth, publication, pistes]
---

## Objectif utilisateur

La personne que Takussan refuse après Google sait pourquoi, au lieu de croire que Google l'a refusée et de recommencer.

## Contexte

Réf : **P296.02** du fichier de pistes. La page de retour rangeait tout refus de l'API sous « Le fournisseur a refusé la
connexion ». L'entrée par numéro dit déjà ces trois causes (TCK-2601).

## Décision du porteur (déléguée)

> au retour de Google ou de Facebook, trois refus de l'API se disent par leur cause, d'après un code pris dans une liste fermée : compte bloqué (403 `account_blocked`), maintenance (503 `maintenance.in_progress`), débit dépassé (429). Mêmes textes sur `/auth/login` et dans la feuille de `/publish`, repris tels quels : `auth.phoneLogin.blocked`, `errors.maintenance.defaultMessage`, `auth.phoneLogin.tooMany`. Aucun texte neuf ; un code inconnu dans l'URL n'affiche rien de plus qu'aujourd'hui ; tout autre refus garde le message actuel ; le retour sur `/publish` reste une constante de la liste blanche de TCK-2777, l'annonce intacte et la feuille rouverte au numéro ; reste : le message de l'adresse déjà prise (409), qui demande un texte neuf et se tranche avec P296.01

## Contrat de données

Aucun changement d'API. Lus : 403 `account_blocked`, 503 `maintenance.in_progress`, 429.

## Contraintes strictes (métier)

- Le code voyage dans l'URL : il vient d'une liste fermée, un code inconnu n'affiche rien.
- Le retour sur `/publish` reste une constante de la liste blanche de TCK-2777.
- Aucun texte neuf.

## Delta à produire

- [x] La page de retour garde la cause du refus, pour `/auth/login` et pour `/publish`.
- [x] La connexion (numéro et e-mail) et la feuille de `/publish` rendent le texte existant.

## Critères d'acceptation

- [x] AC1 — Chacun des trois refus mène à son code, aux deux portes ; un autre 403, un autre 503, un 409 et une panne du réseau gardent le message commun.
- [x] AC2 — Les deux voies de la connexion affichent la cause.
- [x] AC3 — Dans `/publish`, la feuille se rouvre au numéro, l'annonce intacte, avec la cause.
- [x] AC4 — Un code inconnu dans l'URL n'affiche rien.

## Reste à faire

le message de l'adresse déjà prise (409), qui demande un texte neuf et se tranche avec P296.01

## Hors périmètre

- Le refus du second facteur après Google, que son écran dit lui-même.

## Notes d'implémentation

- Avant correctif, 15 tests rouges sur 101. Ablation de la lecture du refus : 12 rouges ; les trois autres reçoivent la
  reprise en propriété, et ne passent pas par elle.
- Deux traducteurs à espace nommé, et non un traducteur à la racine : à la racine, `check:i18n-namespaces` prend une clé
  de capacité de l'assistant (`agency.…`) pour un espace de libellés.
