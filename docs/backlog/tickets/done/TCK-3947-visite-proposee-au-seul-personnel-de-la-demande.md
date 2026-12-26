---
id: TCK-3947
title: "« Proposer une visite » n'est montré qu'au personnel de l'agence de la demande"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-341--états-posés-par-les-tests-quaucune-route-ne-donne"
tags: [front, demandes, visites, bailleur, pistes]
---

## Objectif utilisateur

Un bailleur qui reçoit une demande n'y trouve que les gestes que l'API lui accorde.

## Contexte

Réf : **P341.02** du fichier de pistes. Planifier pour un tiers est réservé au personnel actif de l'agence (TCK-590, TCK-2582). La boîte offrait pourtant le geste au bailleur destinataire, et l'API répondait toujours 403.

## Contraintes strictes

- L'API ne change pas.
- WhatsApp, Appeler, E-mail, « Convertir » et « Traiter » restent.
- L'agence comparée est celle de la demande, pas celle du compte.

## Delta à produire

- [x] `ContactLeadsInbox` : le geste, la touche V et la lecture des créneaux suivent `useAgenceDuPersonnelActif()`.
- [x] `boite/pieces.tsx`, `DemandeOuverte` : trois boutons et deux légendes ; aucune barre vide quand il ne reste aucun geste.
- [x] Tests : `ContactLeadsInbox.test.tsx`.

## Critères d'acceptation

- [x] AC1 — bailleur, au bureau et au téléphone : aucun geste de visite, V sans effet, créneaux non lus.
- [x] AC2 — demande d'une autre agence que celle du profil actif : pas de geste.
- [x] AC3 — personnel de l'agence : rien ne change.

## Notes d'implémentation

- Quatre tests rouges avant le correctif.
- Le geste paraît une fois les espaces du compte lus, comme dans la messagerie et l'agenda.
