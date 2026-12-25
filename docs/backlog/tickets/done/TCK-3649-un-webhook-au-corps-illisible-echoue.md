---
id: TCK-3649
title: "Un webhook signé dont le JSON est illisible n'est plus acquitté : il échoue, et le fournisseur renvoie"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#63-integrationwebhooklog-"
  adr:
    - "docs/adr/0051-lien-porteur-de-paiement-et-journal-des-webhooks.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-301--texte-reçu-avec-un-octet-nul-un-caractère-invisible-ou-de-lutf-8-invalide"
tags: [api, webhooks, paiements, whatsapp, pistes]
---

## Objectif utilisateur

Un paiement reçu ou un message écrit n'est jamais perdu en silence : l'équipe le voit, et le fournisseur le renvoie.

## Contexte

Réf : **P301.02** du fichier de pistes, `validé`. Critère accordé : V1. Un corps que PHP ne décode pas (moitié d'émoji, octet hors UTF-8) devient une entrée vide pour Laravel : Wave, Lemon Squeezy (route du paquet) et WhatsApp répondaient 200, ligne `processed`.

## Décision du porteur

> après la signature, un corps annoncé en JSON qui ne se décode pas n'est ni réparé ni traité : ligne `failed` avec un code propre, réponse 5xx pour que le fournisseur renvoie ; au même endroit pour tous les webhooks ; tests : le corps mesuré, Wave et WhatsApp → 5xx, ligne `failed`, rien d'écrit ; corps sain → inchangé ; spec : ADR-0051 § 4, écrite ou amendée par la session

L'amendement d'ADR-0051 est déjà écrit (2026-12-25).

## Hypothèses (mode sans humain)

- Le 5xx est un 500, code `webhook.body_unreadable`. Un corps vide n'est pas « illisible » : il garde sa réponse d'avant.
- « Tous les webhooks » comprend les accusés SMS, qui s'authentifient par jeton et par IP.

## Delta à produire

- [x] `CorpsDeWebhook` : la règle, écrite une fois.
- [x] Jugée par `WebhookJournal::authenticated()` pour tous les canaux, par les trois pilotes de paiement juste après la signature, par la route du paquet Lemon Squeezy, et par le rejeu.
- [x] Code `webhook.body_unreadable` en `fr`, `en` et `wo` (texte français).

## Critères d'acceptation

- [x] Neuf routes, trois corps illisibles chacune : 500, ligne `failed` authentifiée, rien d'apparié.
- [x] Wave : l'échéance reste en retard, puis le renvoi sain la solde.
- [x] WhatsApp : un STOP dans ce corps n'est ni appliqué ni acquitté.
- [x] Mal signé : la ligne reste `rejected`. Rejoué : la ligne échoue de même.

## Hors périmètre

Une ligne du canal `messagerie` ne se rejoue jamais, corps sain compris : `WebhookJournal::HEADER_WHITELIST` ne garde aucun en-tête pour lui, donc pas sa signature. Vu au passage, non corrigé ici.

## Notes d'implémentation

- Le contrôleur du paquet Lemon Squeezy rend 200 avant l'événement qui authentifie la ligne : le refus passe donc par un middleware, placé après celui de la signature, que la route nomme désormais elle-même (Laravel ne le joue qu'une fois).
- Ablations : journal, 6 rouges ; pilotes Wave, Orange Money et Lemon Squeezy, 1 chacun ; rejeu, 4 ; route du paquet, 1 ; authentification dans le service de paiement, 4.
