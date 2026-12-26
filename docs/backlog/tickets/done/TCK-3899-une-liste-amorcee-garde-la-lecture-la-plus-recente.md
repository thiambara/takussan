---
id: TCK-3899
title: "Une liste amorcée par le serveur montre la lecture la plus récente"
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

L'admin qui rouvre la liste des bailleurs ou des prestataires y lit ce que le serveur vient de rendre, pas la liste de sa visite d'avant.

## Contexte

Réf : **P323.06** du fichier de pistes. Troisième ticket de la décision (ADR-0150 § 4). Le changement fait par un collègue, ou sur un autre appareil, n'apparaissait qu'après cinq minutes, alors que la page venait d'être relue.

## Décision du porteur (déléguée)

> validé — option (a), ADR-0150 : une seule table des clés par famille d'objet (bien, client, bailleur, agence), construite sur les fabriques de clés existantes, lue par un seul hook qui enveloppe l'action serveur et `router.refresh()` ; une garde refuse une action d'écriture de ces familles appelée hors du hook ; dans un second ticket, les `useMutation` et `useApiMutation` de ces familles lisent la même table ; dans un ticket à part, `initialDataUpdatedAt` à l'heure de la lecture serveur pour `OwnersList` et `ServiceProvidersList` ; tests : chaque famille périme ses clés au succès, aucune à l'échec, aucune clé de la table sans lecteur

## Contraintes strictes (métier)

- Une page rejouée par le routeur, plus ancienne que le cache, ne remplace pas une lecture plus fraîche.
- Aucune requête de plus quand la page du serveur suffit.

## Delta à produire

- [x] `lectureHorodatee` : la lecture du serveur et l'heure où elle est partie.
- [x] `useListeAmorcee` : `initialDataUpdatedAt`, et la page posée quand elle est plus récente que le cache.
- [x] `OwnersList` et `ServiceProvidersList`, et leurs deux pages, l'emploient.

## Critères d'acceptation

- [x] AC1 — Liste rouverte avec une page plus récente que le cache : la page neuve se lit, sans requête.
- [x] AC2 — Rouverte avec une page plus ancienne : le cache reste.
- [x] AC3 — Page de plus de cinq minutes rejouée : la liste se relit.

## Hors périmètre

- Les autres écrans amorcés par `initialData` ou par hydratation : la décision nomme ces deux listes.

## Notes d'implémentation

- `initialDataUpdatedAt` seul n'aurait rien changé au cas rapporté : React Query n'emploie `initialData` que sur un cache vide (lu dans `query.js`, `setOptions`). Il ne donne que l'âge de la page ; l'effet fait le reste.
- L'heure est prise AVANT la lecture : une écriture survenue pendant ne passe pas pour lue.
- Limite : les deux heures viennent de deux horloges. Un appareil en retard de plusieurs minutes peut, à la réouverture, préférer la page du serveur à sa propre lecture ; un appareil en avance garde son cache comme avant.
- Ablation : sans l'effet, la page neuve reste cachée ; sans l'heure, la page rejouée ne se relit pas.
