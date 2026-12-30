---
id: TCK-3529
title: "L'heure de la visite n'est promise par e-mail qu'à un compte qui en a un"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2503]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-297--phrases-qui-promettent-un-avis-ou-son-canal-face-à-ce-que-le-code-envoie"
tags: [front, visites, pistes]
---

## Objectif utilisateur

Qui demande une visite sans avoir d'e-mail sur son compte sait où lire l'heure.

## Contexte

Réf : **P297.08** du fichier de pistes. L'écran de suite promettait un e-mail à tout compte connecté. Trois blocs `steps.phone` des assistants d'invité n'avaient plus de lecteur. Critère accordé : V7.

## Décision du porteur (déléguée)

> visite demandée avec un compte : la phrase actuelle reste quand le compte a un e-mail ; sans e-mail, elle devient « Vous recevrez l’heure de la visite dans votre espace. » (`en` : « You will receive the visit time in your account. » ; `wo` : le texte français) ; WhatsApp n'est pas annoncé, et la phrase du visiteur sans compte ne change pas ; les blocs `steps.phone` des trois assistants d'invité (`owners`, `agents`, `serviceProviders`) sont retirés des trois langues, avec leurs lignes dans `promesses-de-delai.test.ts` ; aucun changement de l'API ni des envois ; tests : compte avec e-mail → « et par e-mail », compte sans e-mail → la phrase courte, sans le mot e-mail ; reste : la phrase « Le client sera prévenu et pourra compléter son dossier. » de la saisie d'une demande, pour un client sans compte, à trancher avec P297.03

## Delta à produire

- [x] L'écran de suite choisit sa phrase d'après l'e-mail du compte.
- [x] `steps.phone` retiré de `owners`, `agents` et `serviceProviders` dans les trois langues, avec ses lignes du registre des délais.

## Critères d'acceptation

- [x] Compte avec e-mail : « … dans votre espace et par e-mail ».
- [x] Compte sans e-mail : « Vous recevrez l'heure de la visite dans votre espace. », sans le mot e-mail.
- [x] Visiteur sans compte : phrase inchangée.

## Reste à faire

La phrase « Le client sera prévenu et pourra compléter son dossier. » de la saisie d'une demande, pour un client sans compte, à trancher avec P297.03.

## Notes d'implémentation

- Dans `promesses-de-delai.test.ts`, la preuve du délai de 5 minutes que citaient les « idem » passe à la première entrée restante.
- Ablation : sans la condition, le compte sans e-mail rougit seul.
