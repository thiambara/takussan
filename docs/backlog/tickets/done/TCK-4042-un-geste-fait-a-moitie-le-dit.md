---
id: TCK-4042
title: "Un statut ou des capacités refusés disent aussi ce qui vient d'être fait"
status: done
phase: P3
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#4-gestion-des-annonces"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-350--gestes-faits-de-plusieurs-requêtes-coupés-au-milieu"
tags: [front, biens, roles, messages, pistes]
---

## Objectif utilisateur

La personne dont la seconde moitié d'un geste est refusée sait que la première est faite.

## Contexte

Réf : **P350.08** du fichier de pistes. « Passer le bien en … » clôt les demandes cochées avant le statut (TCK-3542), et l'éditeur de rôle enregistre l'identité avant les capacités : un refus de la seconde écriture ne disait que ce refus.

## Décision du porteur (déléguée)

> deux phrases, sans changer l'ordre des écritures : 1) passer un bien « Loué », « Vendu », « Archivé », « Indisponible » ou « En maintenance » : si le statut est refusé alors que des demandes cochées viennent d'être closes, le dialogue ajoute à la raison « Les demandes cochées sont closes ; le statut du bien n'a pas changé. » ; sans demande close, le message ne change pas ; 2) rôle d'agence : si les capacités sont refusées alors que l'identité vient d'être enregistrée dans le même geste, l'écran ajoute à la raison « Le nom et la description sont enregistrés ; les capacités ne le sont pas. » ; si l'identité n'était pas modifiée, ou si c'est elle qui est refusée, le message ne change pas ; aucune règle de capacité ne change ; textes en `fr` et `en`, texte français en `wo` ; tests : les deux cas de chaque écran ; reste : l'alerte créée à l'accueil dont le réglage WhatsApp a échoué, l'écran étant quitté aussitôt

## Contraintes strictes (métier)

- L'ordre des écritures ne change pas (TCK-3542).
- Aucune règle de capacité ne change.

## Delta à produire

- [x] `PasserLeBienDialog` : « Les demandes cochées sont closes ; le statut du bien n'a pas changé. » sous la raison (`bienLoue.demandes.closesSansLeStatut`).
- [x] `AgencyRoleEditor` : « Le nom et la description sont enregistrés ; les capacités ne le sont pas. » sous la raison (`admin.roles.editor.identite_seule`).

## Critères d'acceptation

- [x] AC1 — Statut refusé après une demande close → la raison et la phrase ; rien de coché → la raison seule.
- [x] AC2 — Capacités refusées après l'identité → la raison et la phrase ; identité non modifiée, ou refusée elle-même → la raison seule.

## Reste à faire

- l'alerte créée à l'accueil dont le réglage WhatsApp a échoué, l'écran étant quitté aussitôt

## Hors périmètre

- Une coupure de réseau : rien ne dit alors si la seconde écriture est passée, et la phrase ne s'affiche pas.

## Notes d'implémentation

- Au second essai, la demande close n'est plus cochée ni visible : `dejaCloses` garde la phrase vraie.
- Ablation : les deux conditions de l'éditeur et les trois du dialogue, retirées une à une → rouge chacune.
