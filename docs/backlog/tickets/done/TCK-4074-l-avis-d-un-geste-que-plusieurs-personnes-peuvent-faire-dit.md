---
id: TCK-4074
title: "L'avis d'un geste que plusieurs personnes peuvent faire dit qui l'a fait"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md"
  adr:
    - "docs/adr/0032-l-api-n-ecrit-plus-de-prose.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-374--avis-dun-geste-à-plusieurs-parties-sans-dire-laquelle-a-agi"
tags: [api, front, notifications, pistes]
---

## Objectif utilisateur

Qui reçoit l'avis d'une annulation, d'une fin de travaux ou d'une contestation sait quelle partie a agi.

## Contexte

Réf : **P374.01**, **P374.02**, **P374.03**, **P374.04**, **P374.05**, **P374.06** du fichier de pistes. Une dizaine d'avis taisaient l'auteur ou l'attribuaient à la mauvaise personne.

## Décision du porteur (déléguée)

> Le texte dit la partie (« l'agence »), pas le nom.
>
> Un geste du système ou de la console n'a pas d'auteur affiché.

## Contraintes strictes (métier)

- Le paramètre `by` est facultatif : un avis d'avant garde son texte.
- Une partie, jamais un nom de personne.
- Le SMS et le gabarit WhatsApp ne changent pas.

## Delta à produire

- [x] `NotificationCode::PARAM_PARTY`, paramètre `by`, variante `body_by` (API et cloche), libellés `notifications.parties`.
- [x] Réservation annulée, intervention annulée, terminée, confirmée ou contestée, état des lieux contesté, engagement reporté ou annulé.
- [x] Demande de résiliation ou d'annulation de vente : `intro_by`, et un corps dans la cloche.
- [x] La cloche rend le motif partagé d'une réservation annulée.

## Critères d'acceptation

- [x] AC1 — Réservation annulée par le client, le bailleur, l'agence → l'avis le dit.
- [x] AC2 — Intervention terminée par l'agence → « marquée terminée par l'agence » ; par le prestataire → texte d'avant.
- [x] AC3 — Avis sans `by` → texte d'avant.

## Hors périmètre

- Les avis au client sans compte (SMS) : le SMS ne dit pas l'auteur.
