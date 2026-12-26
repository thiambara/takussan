---
id: TCK-3885
title: "Un bien archivé, loué, vendu ou dépublié ne demande plus s'il est disponible"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: [TCK-3887, TCK-3889, TCK-3891, TCK-3893, TCK-3895, TCK-3897]
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#16-crm--relation-client"
  adr:
    - "docs/adr/0150-une-ecriture-perime-ses-lectures-par-une-table-des-cles.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-323--page-relue-au-serveur-bloc-du-navigateur-resté-sur-létat-davant"
tags: [front, cache, pistes]
---

## Objectif utilisateur

L'agent qui retire un bien de la vitrine ne lit plus, sur sa fiche, une question ni un compte de clients que l'API ne sert plus.

## Contexte

Réf : **P323.01** du fichier de pistes. Un geste de statut ou de visibilité ne relisait que la page serveur ; la question de disponibilité et les clients rapprochés se lisent au navigateur. Première pierre de la table des clés de l'ADR-0150.

## Contraintes strictes (métier)

- Ni la règle de la question (`openSince`), ni celle du rapprochement (`UNOFFERABLE_STATUSES`) ne changent : seule la lecture est refaite.
- Un geste refusé ne relit rien.

## Delta à produire

- [x] La table des clés qu'une écriture périme, famille « bien », et le hook qui enveloppe une action serveur (ADR-0150 §§ 1 et 2).
- [x] Les gestes du menu, le dialogue « Loué / Vendu / Archiver », la publication, le lot de la liste et la réponse à la question passent par eux.

## Critères d'acceptation

- [x] AC1 — Archivé, loué ou vendu : ni question ni compte de clients.
- [x] AC2 — Dépublié : plus de question ; les clients restent, un bien privé leur correspond encore.
- [x] AC3 — « Il est loué » répondu à la question : plus de compte de clients.
- [x] AC4 — Un geste refusé ne relance aucune lecture.

## Hors périmètre

- Les autres écritures d'un bien (assistant, édition, photos, contacts) : TCK-3895.
- Les biens correspondants d'une fiche client ne sont pas périmés par un geste sur un bien : leur clé est rangée par client.

## Notes d'implémentation

- `router.refresh()` puis `router.push()` : Next abandonne la relecture en attente et ne la rejoue pas (`app-router-instance.js`, lu). Un geste qui navigue passe donc `relirePage: false` et relit APRÈS sa navigation (dupliquer, supprimer).
- `src/test/requetes.tsx` donne un client de requêtes aux tests d'avant `rendre` qui doublent `AuthContext` ; 16 fichiers l'emploient.
- Ablation : la famille « bien » vidée, 5 cas rouges sur 6 (le sixième garde l'échec).
