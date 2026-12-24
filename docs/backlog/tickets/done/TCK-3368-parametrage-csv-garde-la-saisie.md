---
id: TCK-3368
title: "Le paramétrage CSV de l'import garde ce qu'on y tape quand il se relit"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-284--écran-démonté-par-la-lecture-dont-il-dépend"
tags: [front, rapprochement, saisie, pistes]
---

## Objectif utilisateur

L'administrateur d'agence quitte l'onglet pour lire les en-têtes de son relevé, revient, et retrouve les colonnes déjà tapées.

## Contexte

Réf : **P284.02** du fichier de pistes. Le formulaire était monté sous l'heure de la dernière lecture : toute relecture, même
identique, le remettait à zéro, et une relecture en panne le remplaçait par l'erreur (règle écrite de TCK-3160).

## Delta à produire

- [x] Le formulaire ne repart de zéro que si le paramétrage lu a changé.
- [x] Une relecture en panne garde le formulaire ; un refus ou une absence le remplace.

## Critères d'acceptation

- [x] AC1 — Relecture en 200 identique, en 503 ou en 429 : la saisie reste.
- [x] AC2 — Paramétrage changé entre-temps : le formulaire le montre.
- [x] AC3 — Relecture en 403 : l'erreur remplace le formulaire.

## Hors périmètre

- Le message « enregistré », qui disparaît quand l'enregistrement change le paramétrage et remonte le formulaire (inchangé).

## Notes d'implémentation

- La clé tirée du contenu est préférée à une clé posée sur l'enregistrement : un paramétrage périmé en cache, relu à
  l'ouverture, doit encore céder la place à celui du serveur, sans quoi l'enregistrer écraserait le travail d'un collègue.
- Sans le correctif : 3 rouges sur les 5 tests du paramétrage.
