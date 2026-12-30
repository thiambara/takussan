---
id: TCK-3897
title: "Les écritures par `useMutation` périment la même table que les actions serveur"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
    - "docs/features.md#112-agence--équipe"
  adr:
    - "docs/adr/0150-une-ecriture-perime-ses-lectures-par-une-table-des-cles.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-323--page-relue-au-serveur-bloc-du-navigateur-resté-sur-létat-davant"
tags: [front, cache, pistes]
---

## Objectif utilisateur

Un référent désigné, une carte glissée au pipeline, une invitation relancée ou un portefeuille passé se lisent partout où l'écran les montre, comme les écritures par action serveur.

## Contexte

Réf : **P323.06** du fichier de pistes. Second des trois tickets de la décision. Chaque mutation tenait sa propre liste de clés, incomplète ; le bandeau de modération périmait `['dashboard-properties']`, que rien ne lit.

## Décision du porteur (déléguée)

> validé — option (a), ADR-0150 : une seule table des clés par famille d'objet (bien, client, bailleur, agence), construite sur les fabriques de clés existantes, lue par un seul hook qui enveloppe l'action serveur et `router.refresh()` ; une garde refuse une action d'écriture de ces familles appelée hors du hook ; dans un second ticket, les `useMutation` et `useApiMutation` de ces familles lisent la même table ; dans un ticket à part, `initialDataUpdatedAt` à l'heure de la lecture serveur pour `OwnersList` et `ServiceProvidersList` ; tests : chaque famille périme ses clés au succès, aucune à l'échec, aucune clé de la table sans lecteur

## Contraintes strictes (métier)

- Un refus ne périme pas la famille. Exceptions gardées d'avant : une carte glissée, une étape proposée et l'annulation d'un passage d'étape relisent aussi sur refus, qui dit que l'état lu a changé.

## Delta à produire

- [x] Client : référent (liste et fiche), contact enregistré, carte glissée, étape proposée appliquée ou remise à plus tard, passage d'étape annulé.
- [x] Bien : resoumission et décision de modération, agent principal désigné.
- [x] Bailleur : invitation envoyée, relancée ou révoquée, mandat modifié.
- [x] Passation d'un portefeuille : les biens et les clients.
- [x] `perimer` rend une promesse, pour les gestes qui attendent la relecture avant de rendre la main.

## Critères d'acceptation

- [x] AC1 — Sept de ces gestes, joués par leur vrai hook ou leur vrai bouton : toute la famille se périme au succès.
- [x] AC2 — Refusés, ceux qui ne relisent pas sur refus ne périment rien.
- [x] AC3 — Aucune clé sans lecteur : `['dashboard-properties']` disparaît.

## Hors périmètre

- Les gestes d'une autre famille (visite, réservation, demande, facture, calendrier d'un bien) gardent leurs clés : l'ADR-0150 ne couvre que quatre familles.
- La console de la plateforme, qui a son propre catalogue de biens.
- Une garde sur les mutations : l'ADR n'en demande une que pour les actions serveur.

## Notes d'implémentation

- `perimer` devenu une promesse : un `act(() => perimer(…))` non attendu laisse React en suspens et vide tous les rendus des tests suivants.
- `PropertyCollaboratorsPanel` périme AVANT de poser la réponse : l'inverse marquerait périmée la réponse toute fraîche.
- L'état d'avant tient lieu d'ablation : les 7 gestes étaient rouges.
