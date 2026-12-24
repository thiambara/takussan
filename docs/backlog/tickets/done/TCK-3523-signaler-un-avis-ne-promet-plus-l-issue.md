---
id: TCK-3523
title: "Signaler un avis ne promet plus d'en connaître l'issue"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-597]
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
    - "docs/features.md#111-avis--réputation"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-297--phrases-qui-promettent-un-avis-ou-son-canal-face-à-ce-que-le-code-envoie"
tags: [front, avis, pistes]
---

## Objectif utilisateur

Qui signale un avis ne lit plus une promesse que personne ne tient.

## Contexte

Réf : **P297.01** du fichier de pistes. Le même dialogue sert l'annonce et l'avis, et promettait l'issue dans les deux cas ; seule la modération d'une annonce écrit au signaleur. Critère accordé : V7.

## Décision du porteur (déléguée)

> « Vous serez prévenu de l'issue. » ne se rend plus que pour le signalement d'une annonce, à une personne connectée ; pour un avis, le dialogue dit seulement « Merci, nous allons examiner ce signalement. », connecté ou non ; aucun texte neuf, aucun changement de l'API ; tests : annonce et connecté → la promesse, avis et connecté → pas de promesse, sans compte → pas de promesse dans les deux cas ; reste : prévenir les signaleurs d'un avis de son issue

## Delta à produire

- [x] `ReportDialog` ne rend « Vous serez prévenu de l'issue. » que si l'appelant dit que l'issue est annoncée ; seul le signalement d'une annonce le dit.

## Critères d'acceptation

- [x] Annonce, connecté : la promesse.
- [x] Avis, connecté : « Merci, nous allons examiner ce signalement. », seul.
- [x] Sans compte : pas de promesse, pour l'annonce comme pour l'avis.

## Reste à faire

Prévenir les signaleurs d'un avis de son issue.

## Notes d'implémentation

- Le défaut est « rien n'est promis » : un troisième appelant devra le demander.
- Ablations : dialogue d'origine, l'avis connecté rougit ; annonce qui ne le demande plus, le cas de l'annonce rougit.
