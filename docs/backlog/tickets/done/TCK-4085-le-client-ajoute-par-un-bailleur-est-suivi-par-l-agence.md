---
id: TCK-4085
title: "Le client ajouté par un bailleur est suivi par l'agence, qui apprend s'il fait double"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
    - "docs/features.md#23-notifications"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-385--fiche-client-née-dune-conversion-par-le-bailleur"
tags: [api, front, crm, notifications, bailleur, pistes]
---

## Objectif utilisateur

L'agence suit et range les fiches que ses bailleurs font naître.

## Contexte

Réf : **P385.01**, **P385.02** du fichier de pistes. Un bailleur qui convertit une demande crée une fiche dans le CRM de l'agence : sans référent, et parfois en double, sans que personne l'apprenne.

## Décision du porteur (déléguée)

> Le double est signalé à l'agence, jamais refusé au bailleur : un refus lui dirait qui est client.

## Contraintes strictes (métier)

- Le bailleur n'apprend jamais qu'une fiche existait déjà.
- Le référent est du personnel actif de l'agence.

## Delta à produire

- [x] `ContactLeadService::convert()` : référent du mandat, sinon agent principal du bien.
- [x] Avis `lead.converted_twice` (« à traiter ») et cible `customer` des notifications, textes de l'API et du front.

## Critères d'acceptation

- [x] AC1 — Bailleur seul → fiche sans référent ; agent principal → lui ; référent du mandat → lui d'abord.
- [x] AC2 — Même téléphone qu'une fiche de l'agence → avis à l'agence, réponse identique pour le bailleur ; sinon aucun avis.

## Hors périmètre

- Aucune fusion de fiches : l'agence supprime elle-même le double.
