---
id: TCK-3239
title: "La demande de contact relit le bien sous verrou : elle suit un bien repris au même instant"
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
    - "docs/features.md#12-recherche--découverte-publique"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0079-la-publication-sous-mandat-takussan.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [radar, mandat, demandes, concurrence, back, pistes]
---

## Objectif utilisateur

L'annonceur qui vient de reprendre son bien reçoit la demande du visiteur qui écrivait à ce moment-là.

## Contexte

Réf : **P265.08** du fichier de pistes. Règle déjà écrite : ADR-0079, amendement du 2026-10-30, § 3 — les demandes et les clics suivent le bien, avec l'annonceur pour destinataire. La reprise réécrit les lignes en base une seule fois ; une demande écrite juste après, depuis un bien lu avant, lui échappe.

## Contrat de données

- Aucun changement de contrat : mêmes routes, mêmes codes, dont le 409 `lead.contact_unavailable` existant.

## Contraintes strictes (métier)

- L'agence, le destinataire et les personnes prévenues viennent de la même lecture, sous verrou partagé du bien.
- Les avis partent après le commit.

## Delta à produire

- [x] `ContactLeadService::forProperty()` et `recordClick()` relisent le bien sous verrou partagé avant d'écrire.

## Critères d'acceptation

- [x] AC1 — Bien lu, reprise confirmée, puis demande : elle porte l'espace de l'annonceur, et lui seul en est prévenu.
- [x] AC2 — De même pour un clic.
- [x] AC3 — Plus personne pour lire la demande après la relecture : 409, rien d'écrit.

## Hors périmètre

- La demande de visite, qui passe par `GestesDeLaVisite::demander()` : elle verrouille déjà le bien, mais son agent est choisi avant.

## Notes d'implémentation

- Les trois tests étaient rouges avant le correctif. Ablation du seul verrou partagé : AC1 rougit (aucun `for share`). Deux
  processus réels n'ont pas été joués.
- La relecture garde un bien supprimé entre-temps (`withTrashed`) : la demande s'écrit comme avant ce ticket.
