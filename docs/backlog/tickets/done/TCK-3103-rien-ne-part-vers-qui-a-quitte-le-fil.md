---
id: TCK-3103
title: "Le pont n'envoie plus rien à une personne retirée du fil avant son accord"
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

La personne retirée d'un fil n'en reçoit plus rien sur WhatsApp, même si elle accepte ensuite
l'invitation qu'on lui avait envoyée.

## Contexte

Réf : **P253.06** du fichier de pistes, `retenu · autonome` (A1 : ADR-0132 § 4, seul un « participant
actif » est joint par le pont).

`NotifyNewMessageJob` filtre les participants à l'écriture du message, mais l'attente d'accord et le repli
d'un échec tardif rappellent `RelayerMessageAuPont` bien après ; `LiensDAction::aLaJonction` ne lisait pas
non plus `left_at`.

## Contraintes strictes (métier)

- La participation se rejuge **au départ**, dans le job, comme la visibilité.
- `JointsParLePont` ne change pas : qui est joint par ailleurs reste le même.

## Delta à produire

- [x] `RelayerMessageAuPont::handle` : rien vers qui n'est plus participant actif du fil.
- [x] `LiensDAction::aLaJonction` : aucun lien vers qui n'est plus participant actif.
- [x] Tests dans `RelaisSortantTest` et `EmissionDesLiensTest`.

## Critères d'acceptation

- [x] AC1 — Invitation, message, retrait, accord : rien ne part.
- [x] AC2 — Message relayé, retrait, puis accusé `failed` : aucun repli.
- [x] AC3 — Intervention assignée, invitation, retrait, accord : ni lien, ni relais de lien.

## Hors périmètre

- `LiensDAction::apresEvenement` : `action_for` ne porte déjà que des participants actifs ; le prestataire
  assigné par la règle du registre (`maintenance.assigned`), lui, n'est pas filtré.
- L'avis `pont.accord` reste écrit dans le fil quitté.
- Un message écarté ainsi reste `repris` : il ne repart pas si la personne revient dans le fil.

## Notes d'implémentation

- Rouge avant correctif : 3 cas. Ablations : garde du job retirée → 2 rouges ; garde d'`aLaJonction`
  retirée → 1 rouge.
