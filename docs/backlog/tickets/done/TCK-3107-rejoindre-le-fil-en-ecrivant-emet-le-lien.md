---
id: TCK-3107
title: "Qui rejoint le fil en écrivant sur WhatsApp reçoit le lien du geste attendu"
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

Le bailleur qui répond sur WhatsApp reçoit le lien pour confirmer la visite que le fil attend de lui.

## Contexte

Réf : **P253.10** du fichier de pistes, `retenu · autonome` (A1 : ADR-0132 § 4 dit jointe la personne dont le
dernier message est arrivé par WhatsApp, § 5 émet le lien « à l'accord ou à la jonction »). Seuls l'accord et
« Joindre » mettaient `EmettreLesLiensALaJonction` en file ; et, une fois jointe ainsi, « Joindre » lui est refusé.

## Contraintes strictes (métier)

- Au passage de non jointe à jointe dans ce fil, et à ce passage seulement ; après le COMMIT.
- Le numéro auquel part le lien ne change pas (P253.04).

## Delta à produire

- [x] `PontEntrant::dansLeFil` : l'état lu avant l'écriture ; non jointe, le job part.
- [x] Test dans `EmissionDesLiensTest`.

## Critères d'acceptation

- [x] AC1 — Visite replanifiée, bailleur non joint, puis son message par le canal : un lien et son relais.
- [x] AC2 — Un second message n'émet rien, même si le premier lien a été révoqué.

## Hors périmètre

- Une pièce reçue sans texte n'écrit pas de message : elle ne joint pas la personne, donc n'émet rien.

## Notes d'implémentation

- Ablations : job non mis en file → 1 rouge ; mis en file à chaque message → 1 rouge (AC2, d'où la révocation
  dans le test : sans elle, l'idempotence du job cache le défaut).
