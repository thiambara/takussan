---
id: TCK-3889
title: "Un bailleur suspendu ou retiré sur sa fiche l'est aussi dans la liste"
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
    - "docs/features.md#112-agence--équipe"
  adr:
    - "docs/adr/0150-une-ecriture-perime-ses-lectures-par-une-table-des-cles.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-323--page-relue-au-serveur-bloc-du-navigateur-resté-sur-létat-davant"
tags: [front, cache, pistes]
---

## Objectif utilisateur

L'admin qui suspend, réactive ou retire un bailleur, ou crée son reversement, retrouve ce statut et ce solde dans la liste des bailleurs.

## Contexte

Réf : **P323.03** du fichier de pistes. La liste est amorcée par `initialData` : déjà visitée, son cache l'emporte sur la page serveur relue. Les gestes de la fiche ne le périmaient pas.

## Contraintes strictes (métier)

- Ni le droit de suspendre ou de retirer, ni un montant ne changent : seule la lecture est refaite.

## Delta à produire

- [x] La famille « bailleur » entre dans la table des clés, sur une racine que tous ses lecteurs emploient.
- [x] Suspendre, réactiver, retirer et le reversement créé depuis la fiche périment la famille ; le choix du bailleur d'un bien et d'un reversement en profite.

## Critères d'acceptation

- [x] AC1 — Suspendu sur la fiche : « Suspendu » dans la liste.
- [x] AC2 — Retiré de l'agence : plus « Actif » dans la liste.
- [x] AC3 — Reversement créé depuis la fiche : « Reste à verser » de la liste suit.

## Hors périmètre

- L'arbitrage entre une page serveur neuve et un cache ancien (`initialDataUpdatedAt`) : TCK-3899.

## Notes d'implémentation

- Le retrait réussi relit aussi l'inventaire de départ encore ouvert, une requête de plus : la clé `['owners', <n>, …]` porte tantôt une agence, tantôt un profil, et ne se vise pas plus finement.
- Ablation : la famille « bailleur » vidée, les 3 cas rouges.
