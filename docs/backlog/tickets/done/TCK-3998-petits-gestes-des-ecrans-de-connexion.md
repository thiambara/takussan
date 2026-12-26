---
id: TCK-3998
title: "Écrans de connexion : page de départ gardée après un nouveau mot de passe, second facteur de publication, nouveau secret"
status: done
phase: P1
family: polish
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-610, TCK-2606, TCK-3630, TCK-3994]
blocks: []
spec_refs:
  features:
    - "docs/features.md#1-authentification--compte-utilisateur"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-340--étapes-dun-parcours-dont-la-preuve-davant-ne-vaut-plus"
tags: [front, auth, publication, profile, pistes]
---

## Objectif utilisateur

Qui change son mot de passe, publie avec un compte protégé ou change de téléphone n'a plus à tout reprendre du début.

## Contexte

Réf : **P340.08** du fichier de pistes.

## Décision du porteur

quatre points : 1) la page de départ de « Mot de passe oublié » est mémorisée un jour dans le navigateur, filtrée par `destinationInterne` au départ et à l'arrivée, et suivie une fois la session ouverte ; 2) à l'étape du second facteur de la feuille de publication, « Renvoyer le code » et « Changer de numéro » de la connexion, repris tels quels ; 3) sur `two_factor_renewal_missing` seulement, « Générer un nouveau secret » rappelle la route existante avec les mêmes preuves, sans en alléger aucune ; 4) le tunnel dit l'indicatif non servi et le délai avec les textes de la connexion, ce que P340.06 règle si elle est livrée avant ; tests : un par point, et adresse externe mémorisée → ignorée ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] « Mot de passe oublié » mémorise sa page de départ un jour ; après le nouveau mot de passe, la connexion la reçoit en `redirect`.
- [x] Feuille de publication : renvoi du code et changement de numéro au second facteur.
- [x] Double authentification : « Générer un nouveau secret » sur `two_factor_renewal_missing`.
- [x] Tunnel de réservation : réglé par TCK-3994 ; un test garde le délai, l'autre l'indicatif.

## Critères d'acceptation

- [x] AC1 — demande partie d'une réservation, nouveau mot de passe → la connexion porte la réservation, une seule fois.
- [x] AC2 — adresse externe, ou mémoire de plus d'un jour → la connexion seule.
- [x] AC3 — second facteur de la feuille → « Renvoyer le code » ramène au code, « Changer de numéro » au numéro.
- [x] AC4 — secret expiré → un autre secret, sous la même preuve ; un code faux ne le propose pas.
- [x] AC5 — tunnel : indicatif non servi et délai dits.

## Hypothèses

- « Demander un nouveau lien », montré quand le lien est mort, emporte aussi la page de départ : sans elle, la nouvelle demande l'effacerait.

## Hors périmètre

- L'activation d'une agence garde son arrivée. L'API ne change pas.

## Notes d'implémentation

- La mémoire a sa propre clé : partagée avec la vérification d'adresse, une demande de mot de passe effacerait l'intention de l'autre.
- Ablations : page non mémorisée → 2 rouges ; renvoi retiré → 1 ; bouton montré à tout refus → 1. Le filtre de lecture retiré seul reste vert : `cheminDEntree` refiltre.
