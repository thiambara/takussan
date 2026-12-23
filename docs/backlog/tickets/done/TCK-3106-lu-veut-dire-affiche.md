---
id: TCK-3106
title: "« Lu » veut dire affiché : lire et répondre s'arrêtent au dernier message à l'écran"
status: done
phase: P1
family: fullstack
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#19-conversationparticipant-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-252--fil-de-messagerie-et-temps-réel-face-à-un-participant-retiré-suspendu-ou-reconnecté"
tags: [api, front, messagerie, pistes]
---

## Objectif

Un message arrivé sans être affiché garde son « non lu », et son auteur ne voit pas « Lu ».

## Contexte

Réf : **P252.04** du fichier de pistes, `validé` (V7).

`PUT /conversations/{id}/read` et l'envoi d'un message posaient `last_read_at` à l'heure de l'appel.

## Décision du porteur

validé — « Lu » veut dire affiché : l'écran envoie l'identifiant du dernier message affiché et `last_read_at` est posé à son `created_at`, sans jamais reculer ; répondre suit la même règle et ne marque pas lu un message d'autrui non affiché ; sans identifiant reçu, le comportement actuel est gardé

## Delta à produire

- [x] API : `last_seen_message_id`, facultatif, sur `PUT …/read` (`MarkConversationReadRequest`) et sur
  `POST …/messages` ; `LectureDuFil::avancer` porte la règle pour les deux.
- [x] Front : `useMarkConversationRead`, `useSendMessage`, `useSendVoiceNote` et `useSendAttachment`
  l'envoient.
- [x] `LuVeutDireAfficheTest`, `ChatView.lu-veut-dire-affiche.tck-3106.test.tsx`.

## Critères d'acceptation

- [x] AC1 — un message postérieur à l'identifiant envoyé reste non lu et sans coche, que le lecteur
  marque le fil lu ou qu'il réponde.
- [x] AC2 — la lecture ne recule jamais ; rien n'est signalé quand elle n'avance pas.
- [x] AC3 — sans identifiant, lire et répondre marquent tout le fil lu.
- [x] AC4 — l'écran envoie le dernier message lu au serveur, pas son propre envoi.

## Hypothèses

- L'identifiant est une position dans le fil : le `created_at` retenu est le plus récent jusqu'à lui. Un
  message affiché puis supprimé ne refuse donc pas la réponse.

## Hors périmètre

- Poser une carte (`POST …/cards`) écrit par le même service sans identifiant : tout le fil est lu,
  comme avant.
- Le premier envoi dans un fil vide part sans identifiant, faute de message affiché.
- `created_at` est à la seconde : un message non affiché de la même seconde que le dernier affiché
  est compté lu.

## Notes d'implémentation

- Avant correctif : 5 rouges sur 6 côté API.
- Ablations API : recul permis → 1 rouge ; messages supprimés exclus → 1 ; réponse rendue à `now()` → 2.
  Front : plus grand identifiant du cache envoyé → 1 ; identifiant relu à chaque essai → 1 ; identifiant
  non envoyé → 2.
- **Piège** : l'empreinte d'idempotence (`EnsureIdempotentWrite`) couvre le corps. Un identifiant relu
  entre deux essais rendait 422 `idempotency.key_reused` au second. Il est donc figé au premier essai,
  par fil, jusqu'au succès.
