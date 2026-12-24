---
id: TCK-3355
title: "« Renvoyer pour validation » relit la fiche et dit que le bien est reparti"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-279---publié---en-ligne---ce-que-disent-les-gestes-dun-bien-que-la-modération-ou-la-vérification-retient"
tags: [front, biens, moderation, pistes]
---

## Objectif utilisateur

L'agent sait que son bien est reparti en validation, sans tomber sur une erreur au second appui.

## Contexte

Réf : **P279.06** du fichier de pistes, `validé (délégué)`. Critère accordé : V7 (message et libellé). Le bandeau reçoit le bien d'une page rendue au serveur, que rien ne relisait après la resoumission.

## Décision du porteur (déléguée)

> au succès de la resoumission, la page se relit (`router.refresh()`) et un message dit « Renvoyé pour validation. » ; le bouton ne se rappuie pas entre-temps ; il s'intitule « Renvoyer pour validation » au lieu de « Corriger et resoumettre », puisqu'il renvoie le bien tel quel ; en cas d'échec, l'écran affiche le motif rendu par l'API, à défaut le texte d'aujourd'hui ; `en` traduit, `wo` porte le français ; reste : un bouton « Modifier l'annonce » dans le bandeau

## Reste à faire

Un bouton « Modifier l'annonce » dans le bandeau.

## Contrat de données

`POST /api/properties/{id}/resubmit`, inchangé ; un refus porte son message localisé.

## Delta à produire

- [x] `PropertyModerationBanner` : relecture de la page, message de succès, bouton fermé jusqu'au bien relu, motif de l'API en cas d'échec.
- [x] Libellé du bouton et message, en `fr` et `en` ; `wo` porte le français.

## Critères d'acceptation

- [x] AC1 — Au succès : `router.refresh()` une fois, « Renvoyé pour validation. », et le bouton reste fermé jusqu'à la relecture.
- [x] AC2 — Refusé une seconde fois, le bien se renvoie de nouveau.
- [x] AC3 — À l'échec : le motif de l'API, à défaut le texte d'avant ; le bouton revient.

## Hors périmètre

- Les textes des bandeaux « en attente » et « approuvé » (P279.01, P279.02).

## Notes d'implémentation

- Le verrou compare le bien envoyé au bien affiché : une page relue en rend un autre. Sur le seul succès de l'appel, le bouton serait resté fermé après un second refus, le bandeau ne se démontant pas.
- Le libellé `wo`, déjà traduit, repasse au français : la décision le demande.
- Ablations, chacune remise : sans relecture, réappui permis, verrou jamais levé, motif ignoré → 1 rouge chacune.
- Écran non ouvert au navigateur.
