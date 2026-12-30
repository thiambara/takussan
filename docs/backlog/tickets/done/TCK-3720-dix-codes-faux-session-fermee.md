---
id: TCK-3720
title: "Après dix codes de second facteur refusés, l'écran invite à se reconnecter et ramène à la page"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-316--navigations-que-lapplication-décide-seule-pendant-une-saisie"
tags: [front, auth, pistes]
---

## Objectif utilisateur

La personne dont la session vient d'être fermée après dix codes faux sait pourquoi, et a un chemin pour revenir à sa page.

## Contexte

Réf : **P316.04** du fichier de pistes. La boîte disait « Reconnectez-vous » sans lien, puis `logout()` laissait la page et la saisie sans session, sans que rien ne le dise.

## Décision du porteur

> validé — après dix codes faux, l'écran passe à l'état de session fermée de TCK-3212, avec son chemin de reconnexion et le retour à la page ; livrable sans attendre P316.02 ; test : dixième code faux → invite à se reconnecter, puis retour à la page

## Contraintes strictes (métier)

- La raison reste dite : le texte existant (`auth.twoFactorGate.sessionClosed`) passe de la boîte à l'écran de session fermée.

## Delta à produire

- [x] `AuthProvider` : fermer la session sans relire le compte, avec son motif.
- [x] La boîte du code récent se retire et passe la main à cet écran.
- [x] L'entrée de la console, qui demande le même code hors de la coque, le montre aussi.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Code refusé qui révoque le jeton : l'invite à se reconnecter paraît, dit pourquoi, et porte la page en retour.
- [x] AC2 — La boîte se retire, l'action refusée n'est pas rejouée, la saisie de la page reste (TCK-3722).
- [x] AC3 — À l'entrée de la console : le même écran.

## Notes d'implémentation

- `GardeDoubleFacteur` ne prend plus `logout` : il quitte la liste `HORS_DES_MENUS` de la garde des chemins de session.
- Le compte n'est pas relu : l'API vient de dire le jeton révoqué, et un relais en panne aurait laissé l'écran sans session.
- Ablations, chacune rouge : session non fermée (2), boîte laissée ouverte (2), raison tue (1).
