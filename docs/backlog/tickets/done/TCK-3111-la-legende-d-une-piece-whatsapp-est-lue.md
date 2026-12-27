---
id: TCK-3111
title: "La légende d'une pièce reçue est lue, une réaction est ignorée, une pièce envoyée se dit non partie"
status: done
phase: P2
family: bug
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
    - "docs/models-spec.md#134-messagerelay-"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-253--pont-whatsapp-et-sms-et-liens-daction"
tags: [api, front, messagerie, pont, whatsapp, pistes, adr-0132]
---

## Objectif utilisateur

L'équipe lit ce qu'une personne écrit sous sa photo WhatsApp, n'est plus dérangée par un 👍, et sait que la photo
qu'elle envoie ne quitte pas Takussan.

## Contexte

Réf : **P253.11** du fichier de pistes, `validé`. Le pilote ne lisait un texte que des types `text`, `button` et
`interactive` : la légende d'une pièce se perdait, une réaction créait un prospect vide ou un avis de pièce, et rien
ne disait qu'une photo du personnel n'était pas partie.

## Décision du porteur

> la légende d'une pièce reçue (image, vidéo, document) est lue comme le texte du message : dans un fil, elle s'écrit au nom de la personne comme un texte reçu, et l'avis `pont.media_non_relaye` est écrit en plus, inchangé, pour la pièce ; d'un numéro inconnu, elle devient le texte du prospect ; une pièce sans légende garde le comportement actuel, aucune pièce n'est téléchargée ni relayée ; une réaction reçue est ignorée : ni avis dans le fil, ni prospect ; sous une pièce envoyée à une personne jointe, le personnel lit « Pièce visible dans Takussan seulement, non envoyée {canal} », au personnel seul

## Contraintes strictes (métier)

- Aucune pièce n'est téléchargée ni relayée (ADR-0132 § 1, § 4).
- `relays` reste réservé au personnel actif de l'agence du fil ; aucun numéro n'en sort.

## Delta à produire

- [x] `WhatsappCloud::normaliser` : la légende est le texte, `media` reste posé ; `reaction` n'est pas un message.
- [x] `PontEntrant::dansLeFil` : le texte, puis l'avis de la pièce.
- [x] `MessageRelay::STATUS_NON_RELAYE`, écrit par `RelayerMessageAuPont` pour une pièce du personnel vers une personne jointe.
- [x] `MessageResource` : `relays` aussi sous une pièce ; écran : la phrase, une fois par canal.

## Critères d'acceptation

- [x] AC1 — Image, vidéo ou document avec légende, d'une personne connue : un texte à son nom et l'avis `pont.media_non_relaye`.
- [x] AC2 — D'un inconnu : la légende est le texte du prospect ; sans légende, il reste sans texte.
- [x] AC3 — Une réaction n'écrit rien : ni avis, ni prospect, ni relais.
- [x] AC4 — Une pièce vers une personne jointe : rien ne part, le personnel lit la mention, le locataire non.

## Hypothèses

- « Pièce » : photo, PDF et note vocale, les trois types qu'un participant envoie hors texte.
- La légende étant « lue comme le texte du message », un « STOP » en légende est une opposition ; l'avis `pont.stop` est
  alors écrit, pas celui de la pièce.
- `{canal}` : le canal du dernier passage de la personne dans ce fil, sinon le premier de l'ordre de repli.
- Personne en attente d'accord : pas de mention, elle n'est pas encore jointe.

## Hors périmètre

- Relayer les médias. Les pièces envoyées avant ce ticket ne portent pas la mention : rien n'en a été tracé.

## Notes d'implémentation

- La trace `non_relaye` ne porte ni numéro ni numéro d'entreprise : avec eux, `RoutageEntrant` y enverrait la réponse
  suivante de la personne, comme si la pièce lui était parvenue.
- Ablations : `WhatsappCloud` d'avant → 4 rouges ; `PontEntrant` d'avant → 1 ; `NotifyNewMessageJob` d'avant → 1 ;
  canal toujours pris en tête du repli → 1.
