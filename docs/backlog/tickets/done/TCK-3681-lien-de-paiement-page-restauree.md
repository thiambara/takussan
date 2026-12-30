---
id: TCK-3681
title: "Lien de paiement : une page rendue par « Précédent » relit l'échéance et rend ses boutons"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-319--écrans-rendus-par-lhistorique-après-un-départ-vers-un-autre-site-ou-une-déconnexion"
tags: [front, payments, pay-link, bfcache, pistes]
---

## Objectif utilisateur

Le locataire sans compte qui revient de la caisse par « Précédent » peut choisir un autre moyen de payer, et ne se voit jamais redemander une échéance déjà réglée.

## Contexte

Réfs : **P319.01** et **P319.02** du fichier de pistes. Même cause : une page rendue par le cache d'historique (`pageshow`, `persisted`) garde l'état d'avant le départ. Les boutons restent en attente, et la somme lue au montage n'est plus relue.

## Contrat de données

`GET /api/pay/{jeton}`, et `POST /api/pay/{jeton}/verify` au retour `success`. Rien de neuf.

## Contraintes strictes (métier)

- Les boutons ne reviennent qu'une fois l'échéance relue : jamais sur une somme périmée.
- Même règle pour la pénalité seule.

## Delta à produire

- [x] Page restaurée : relecture de l'échéance, boutons rendus par cette relecture.
- [x] Tests dans `PayLinkReception.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Départ vers la caisse, puis page restaurée, échéance toujours due → les boutons sont actifs ; de même pour la pénalité seule.
- [x] AC2 — Page restaurée après un règlement → « réglée », sans somme à payer ni bouton de paiement.
- [x] AC3 — Tant que la relecture n'a pas répondu, aucun bouton de paiement ; si elle échoue, l'erreur et « Réessayer ».
- [x] AC4 — Un `pageshow` ordinaire (`persisted` faux) ne relit rien.

## Hors périmètre

- Un crochet partagé pour les départs vers un autre site (P319.04) et la déconnexion (P319.03).

## Notes d'implémentation

- Repasser par l'état de chargement fait les deux gestes à la fois : il démonte les boutons, donc leur attente, et interdit de payer avant la réponse. Remettre seulement `envoi` à `null`, comme dans `AutresVoies`, les aurait rendus sur la somme périmée.
- Au retour `?status=success`, la page restaurée repasse aussi par `verify`, comme un chargement neuf ; un « Réessayer » déjà touché y est oublié et se propose de nouveau.
- Avant correctif : 4 rouges sur 5 (le cinquième garde le `pageshow` ordinaire). Ablations : sans le chargement → 3 rouges ; sans la relecture → 4 ; sans le filtre `persisted` → 1.
- Le retour réel dans un navigateur n'a pas été rejoué ici : l'événement est simulé sous jsdom.
