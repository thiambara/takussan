---
id: TCK-4005
title: "Le titre d'onglet d'une fiche de /app nomme l'objet"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-337--passer-dune-page-à-lautre-de-app-et-de-la-console"
tags: [front, navigation, titres, pistes]
---

## Objectif utilisateur

Deux fiches ouvertes se distinguent dans les onglets et l'historique, et un lecteur d'écran entend le passage de l'une à l'autre.

## Contexte

Réf : **P337.04** du fichier de pistes. Huit fiches sur neuf titraient « Fiche client », « Fiche bien »… pour toutes leurs lignes. Seul le bail disait sa référence.

## Décision du porteur

> le titre d'onglet des fiches de `/app` nomme l'objet : titre du bien, référence quand elle existe, nom pour un client ou un bailleur ; lu au serveur là où la fiche y est déjà lue, et la réponse de la sonde sert aux autres, sans requête de plus ; lecture refusée ou en échec → le titre fixe d'aujourd'hui ; la mesure d'audience n'envoie toujours aucun titre ; tests : deux clients → deux titres ; lecture refusée → titre fixe, aucun nom ; envoi d'audience → titre vide ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- La sonde du layout garde la réponse du `show` (`lireLaFiche`), et `nomDeLaFiche` y lit de quoi nommer la fiche ; `null` sur un refus ou un échec.
- Bien, visite, état des lieux, intervention et document : titre du bien (à défaut, référence du bail). Réservation : sa référence. Client, bailleur : le nom (la raison sociale d'une société).
- Clé `metaTitleNomme` dans les huit espaces, en `fr` et `en`, texte français en `wo`.
- Test : `titre-nomme.tck-4005.test.ts`.

## Critères d'acceptation

- [x] Deux fiches de chaque sorte → deux titres, et une seule lecture de la fiche par rendu.
- [x] Lecture refusée (403) ou en échec (500) → le titre fixe d'avant, sans aucun nom.
- [x] Fiche sans rien à nommer → le titre fixe, jamais un e-mail ni un téléphone, ni le nom d'un visiteur ou d'un fichier.
- [x] La mesure d'audience envoie toujours un titre vide (`MesureAudience.test.tsx`).

## Hors périmètre

- Le titre du bail, qui garde sa propre lecture.
- L'API.

## Reste à faire

distinguer deux visites, interventions, états des lieux ou documents du même bien, qui portent encore le même titre (l'intervention a une référence `INT-0042`, que son `show` ne sert pas)

## Notes d'implémentation

- Le `show` d'une intervention ne sert son bien que sur `include` : la sonde demande maintenant `?include=property`. C'est la même requête, avec le bien en plus.
- Le nom d'une pièce (« CNI Aliou… ») n'entre pas dans le titre : la décision ne le liste pas, et il porte souvent le nom d'une personne.
- Ablations : sonde sans mémoïsation ni `include` → 6 rouges ; échec de lecture non rattrapé → 8 rouges ; correctif remis, 27 verts.
