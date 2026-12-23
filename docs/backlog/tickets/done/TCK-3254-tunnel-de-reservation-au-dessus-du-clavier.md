---
id: TCK-3254
title: "Réservation au téléphone : la barre d'action se pose sur le clavier"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-270--site-public-au-téléphone-pendant-la-saisie"
tags: [front, mobile, ui, pistes, adr-0133]
---

## Objectif utilisateur

Le visiteur qui tape son numéro, puis son code SMS, voit et atteint le bouton qui envoie sa demande.

## Contexte

Réf : **P270.02** du fichier de pistes.

Le tunnel de réservation tient l'écran sans barre d'onglets, et ne s'abonnait pas à la mesure de la fenêtre : sa barre
basse restait sous le clavier. ADR-0133 § 13.

## Décision du porteur

> le tunnel de réservation s'abonne à la mesure de la fenêtre, et sa barre basse se pose sur le clavier en saisie, prix compris, le reste du cadre inchangé ; le champ focalisé reste au-dessus de la barre ; rien ne change hors saisie ; tests : tunnel abonné, barre portant son réglage `saisie:` aux étapes « Recevoir le code » et « Confirmer et envoyer la demande » ; spec : ADR-0133, amendée par la session

## Delta à produire

- [x] L'écran « Votre demande » s'abonne à la mesure de la fenêtre.
- [x] Sa barre basse se pose sur le clavier en saisie, prix compris.
- [x] Le champ focalisé est ramené au-dessus de la barre.

## Critères d'acceptation

- [x] AC1 — Clavier simulé de 336 px, à 390 × 844 et 360 × 740 : « Recevoir le code » et « Confirmer et envoyer la demande » sont dans la fenêtre visible.
- [x] AC2 — Le numéro, le code et le message finissent au-dessus de la barre.
- [x] AC3 — Hors saisie, et dès `lg`, rien ne change.

## Hors périmètre

- L'essai sur un vrai téléphone.

## Notes d'implémentation

- Le défilement est celui de la page : une cale de la hauteur du clavier, cachée derrière lui, permet d'amener au-dessus de la barre jusqu'au dernier champ. Les deux réglages (`BARRE_SUR_LE_CLAVIER`, `CORPS_SOUS_LA_BARRE`) vivent à côté de la mesure ; P270.05 les reprend.
- La barre du code fait 100 px à ces largeurs, et non 73 : le résumé du séjour rétrécit et passe sur deux lignes. Une première marge de 96 px laissait 4 px du champ dessous, vu seulement dans Chrome.
- Banc temporaire, retiré : « Confirmer et envoyer la demande » de 766 à 814 sans le réglage (clavier à 508), de 434 à 482 avec ; à 360 × 740, de 662 à 710 (clavier à 404), puis de 330 à 378.
- Ablation : sans l'abonnement, deux tests rougissent ; sans le réglage de la barre, un.
