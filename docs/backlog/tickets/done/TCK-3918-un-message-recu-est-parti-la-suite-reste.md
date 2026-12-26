---
id: TCK-3918
title: "Un message reçu par l'API est parti, et la phrase tapée pendant l'envoi reste"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3916]
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0155-le-succes-se-dit-des-la-reponse-la-relecture-suit.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-336--le-succès-dun-geste-dit-seulement-après-la-relecture-des-listes"
tags: [front, pistes]
---

## Objectif utilisateur

Écrire deux messages de suite sans perdre le second, et voir le premier dans le fil dès qu'il est parti.

## Contexte

Réf : **P336.02** du fichier de pistes. L'envoi attendait la relecture de toute la colonne des conversations avant de poser la bulle, puis vidait le champ, quoi qu'on y ait tapé entre-temps. TCK-3916 a levé l'attente ; restait le champ vidé sans regarder.

## Décision du porteur (déléguée)

> le message, la pièce jointe et la question à l'assistant du fil sont tenus pour envoyés dès la réponse de l'API : la bulle paraît, le champ se vide, et la relecture de la liste et du fil part sans être attendue ; ce qui a été tapé pendant l'envoi reste dans le champ, sans le texte déjà envoyé s'il est encore au début ; tant qu'il reste du texte, la destination affichée (« Équipe » ou « Fil ») et ses mentions restent avec lui, et le retour à « Fil » se fait quand l'envoi vide le champ ; un échec garde tout comme aujourd'hui ; sans texte neuf ; tests : relecture qui ne répond pas → bulle présente et champ vide, phrase tapée pendant l'envoi conservée et envoyable, phrase tapée à la suite du message sans son début, phrase gardée en mode « Équipe » → elle part en note, jamais au client, légende d'une pièce et question à l'assistant

## Contraintes strictes (métier)

- Une phrase tapée comme note d'équipe ne part jamais au client (TCK-2968, ADR-0154 § 1).
- Un échec garde la saisie, la destination et les mentions.

## Delta à produire

- [x] `resteApresEnvoi` et `apresEnvoi` (`brouillonsParFil.ts`) : le champ garde ce qui a été tapé, sans le texte parti s'il est encore au début.
- [x] Texte et pièce jointe (`ChatView`) : le retour à « Fil » ne se fait que si l'envoi vide le champ.
- [x] Question à l'assistant (`DemanderAuFil`) : même règle.

## Critères d'acceptation

- [x] AC1 — Relecture de la liste sans réponse : la bulle est là, le champ est vide, la phrase suivante part.
- [x] AC2 — Phrase tapée pendant l'envoi : conservée et envoyable ; à la suite du message, sans son début.
- [x] AC3 — Phrase gardée en mode « Équipe » : elle part en note ; le champ vidé, la destination revient à « Fil ».
- [x] AC4 — Légende d'une pièce et question à l'assistant : même règle.

## Hors périmètre

- La note vocale, qui n'a pas de champ.

## Notes d'implémentation

- Ablation : attente remise sur `useSendMessage` et champ toujours vidé → 8 des 9 cas neufs rougissent (reste vert : la question, rien de tapé entre-temps).
- Le texte parti s'ôte à la lettre, comme décidé : « Bonjour, êtes-vous là ? » garde « , êtes-vous là ? ».
