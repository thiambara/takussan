---
id: TCK-3097
title: "Un accusé de l'invitation du pont, arrivé après l'accord, ne défait plus l'accord"
status: done
phase: P2
family: bug
estimate: S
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
tags: [api, messagerie, pont, whatsapp, pistes, adr-0132]
---

## Objectif utilisateur

La personne qui a accepté de recevoir les messages de l'agence sur WhatsApp les reçoit, quel que soit
l'ordre dans lequel le fournisseur livre l'accusé de l'invitation et la réponse à son bouton.

## Contexte

Réf : **P253.01** du fichier de pistes, `retenu · autonome` (A1 : ADR-0132 § 4, une personne est jointe
quand elle a accepté l'invitation, et ne cesse de l'être qu'en écrivant depuis l'application).

L'accord est rangé dans `message_relays.status` (`accepte`), la colonne que les accusés font avancer.
`accepte` n'avait pas de rang : tout accusé arrivé après l'accord le remplaçait.

## Contraintes strictes (métier)

- Aucune migration : l'accord reste dans `status`.
- `updated_at` d'une invitation acceptée date l'accord (`JointsParLePont::juger`) : un accusé n'y touche pas.

## Delta à produire

- [x] `AccusesDuPont` : une invitation `accepte` le reste ; un accusé n'y écrit que `delivered_at` et
      `read_at`, sans toucher `updated_at`.
- [x] `AccusesDuPont` : le relais se lit sous verrou, l'accusé et l'accord pouvant se croiser.
- [x] Tests dans `RelaisSortantTest`.

## Critères d'acceptation

- [x] AC1 — Accord puis `delivered`, `read` ou `failed` sur l'invitation : statut `accepte`, personne
      jointe, le message suivant part.
- [x] AC2 — `delivered_at` et `read_at` sont écrits, `updated_at` ne bouge pas : qui est revenu dans
      l'application ne redevient pas joint par un accusé.
- [x] AC3 — Les accusés d'un message relayé (avance, échec tardif, repli) ne changent pas.

## Hors périmètre

- L'ordre réel de livraison des webhooks de Meta, non mesuré.
- Une réponse au bouton d'une invitation **déjà** acceptée, après un retour dans l'application : elle ne
  rejoint pas la personne (comportement antérieur, inchangé).

## Notes d'implémentation

- Rouge avant correctif : 5 cas (`accepte` devenu `remis`, `lu`, `echec` ; état `en_attente` ; aucun
  `FOR UPDATE`).
- Ablation : `withoutTimestamps` retiré → 3 rouges (`updated_at` avance, la personne revenue dans
  l'application redevient `joint`).
- Un accusé `failed` après l'accord n'écrit rien : la réponse au bouton prouve que l'invitation est arrivée.
- Le verrou est tenu par un test sur la requête (`FOR UPDATE`), pas par une course à deux processus.
