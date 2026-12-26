---
id: TCK-3887
title: "Le titulaire ou l'agent changé, « Agent principal » dit si l'annonce sert un numéro"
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
    - "docs/features.md#11-gestion-des-biens"
  adr:
    - "docs/adr/0150-une-ecriture-perime-ses-lectures-par-une-table-des-cles.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-323--page-relue-au-serveur-bloc-du-navigateur-resté-sur-létat-davant"
tags: [front, cache, pistes]
---

## Objectif utilisateur

L'admin qui change le titulaire d'un bien, ou l'agent d'un lot, lit aussitôt si l'annonce affiche encore un numéro.

## Contexte

Réf : **P323.02** du fichier de pistes. Le transfert ne relisait que la page serveur, et le lot rien d'autre ; le panneau « Agent principal » se lit au navigateur.

## Contraintes strictes (métier)

- Quand le panneau avertit ne change pas (TCK-3308) : seule la lecture est refaite.

## Delta à produire

- [x] Les collaborateurs d'un bien entrent dans la table des clés, famille « bien ».
- [x] Le transfert du titulaire périme la famille ; un lot périme les biens que la réponse dit changés (`updated_ids`).

## Critères d'acceptation

- [x] AC1 — Transfert vers un bailleur sans numéro : l'avertissement paraît.
- [x] AC2 — Transfert vers un bailleur qui en a un : l'avertissement disparaît.
- [x] AC3 — Agent changé en lot : le panneau du bien touché se relit.

## Hors périmètre

- La désignation de l'agent principal, qui écrit déjà sa réponse dans le cache.

## Notes d'implémentation

- Ablation par l'état d'avant : les trois cas étaient rouges avant l'ajout de la clé et l'appel dans `ChangerLeTitulaire`.
