---
id: TCK-3894
title: "Une visite proposée depuis un fil dit quand aucun avis n'est parti"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-332--deux-écrans-qui-créent-le-même-objet-dont-lun-envoie-un-corps-plus-court"
tags: [front, api, messaging, visits, pistes]
---

## Objectif utilisateur

« Proposer un créneau » rend le même compte que l'écran de planification, et ne crée pas de visite hors de l'agence du fil.

## Contexte

Réf : **P332.06** du fichier de pistes. La feuille se fermait au succès sans lire `notification`, ne périmait que la liste des visites, et proposait aussi les biens dont l'agent est le bailleur : une visite y naissait sans la fiche du client.

## Décision du porteur (déléguée)

> créer la visite par `usePlanVisit` ; quand la réponse dit qu'aucun canal n'est parti, garder la feuille ouverte une fois la carte posée, sur la phrase déjà écrite « Ni SMS ni e-mail n'est parti : prévenez {name} par un autre moyen. », jusqu'à ce que la personne la ferme ; quand un canal est parti, la feuille se ferme comme aujourd'hui ; dans « Proposer un créneau » seulement, ne proposer que les biens de l'agence du fil, filtrés côté serveur, et garder le contrôle de la réponse comme filet ; reste : le type de visite et la note dans la feuille, et les visites hors agence déjà créées

## Delta à produire

- [x] La feuille crée la visite par `usePlanVisit`.
- [x] Aucun canal remis : la carte est posée, la feuille reste ouverte sur la phrase existante, avec « Fermer ».
- [x] API : `GET /api/conversations/context/properties` accepte `filter[conversation_id]`, typé par `ListGroupContextPropertiesRequest`, et rend les seuls biens de l'agence du fil. Cette feuille seule l'envoie.

## Critères d'acceptation

- [x] AC1 — `channels: []` et `sms: null` : la phrase s'affiche une fois la carte posée, y compris après une carte reposée.
- [x] AC2 — Un canal parti : la feuille se ferme.
- [x] AC3 — Le filtre rend les biens de l'agence du fil ; rien pour un fil d'une autre agence, illisible ou absent ; 422 sur une valeur mal formée.
- [x] AC4 — Les groupes et « Partager un bien » gardent la liste entière.

## Reste à faire

le type de visite et la note dans la feuille, et les visites hors agence déjà créées

## Hors périmètre

- Le contrôle `horsAgence` de la réponse reste, comme filet.

## Notes d'implémentation

- L'agence du fil est désormais écrite une fois, `ConversationThreadContext::agence()`, partagée par la colonne de contexte et le filtre.
- `canauxRemis` quitte `PiecesDeLaPlanification` pour `lib/visites/canaux-remis.ts` : le composeur n'embarque pas l'écran de planification.
- La phrase est recopiée sous `messaging.poser.creneau` et un test la tient égale à celle de l'écran de planification : lire `visitPlanning` depuis le composeur l'aurait servie à toutes les pages.
- Un SMS retenu par la borne, sans e-mail, compte comme aucun avis : la règle de `canauxRemis`.
