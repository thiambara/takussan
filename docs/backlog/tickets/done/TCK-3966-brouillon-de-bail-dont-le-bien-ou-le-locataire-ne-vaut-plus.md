---
id: TCK-3966
title: "Un brouillon de bail repris rejuge son bien et son locataire, et ne montre jamais un numéro à la place d'un nom"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-2643, TCK-2912, TCK-3604, TCK-3699]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#70-wizarddraft-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-344--brouillons-gardés-longtemps-dont-les-choix-ne-valent-plus"
tags: [front, lease, drafts, pistes]
---

## Objectif utilisateur

Qui reprend un bail commencé il y a des semaines sait tout de suite si le bien ou le locataire choisi ne vaut plus.

## Contexte

Réf : **P344.03** du fichier de pistes. La reprise reposait le bien et le locataire sans les juger : l'écran montrait « 99 », et la raison n'arrivait qu'au refus de la création, ou jamais. TCK-3604 et TCK-2643 ont déjà écrit la règle pour `?property=` et `?customer=`.

## Hypothèses (mode sans humain)

- Au bailleur, l'API ferme la fiche du client (TCK-3695) : ce refus ne juge rien pour lui. La liste des clients de ses dossiers (TCK-3699) juge, sauf si elle est pleine (50) : elle ne prouve alors aucune absence.
- Une panne ne retire rien, mais rien ne part tant que le bien, ou le locataire pour le personnel, n'a pas de nom à l'écran. C'est la règle des réglages non lus (TCK-3491).

## Delta à produire

- [x] Le bien du brouillon hors de la liste se lit seul et passe par `raisonDeNePasRetenir` : gardé et nommé, ou retiré avec ses montants, la raison existante affichée, à l'étape « Bien ».
- [x] Le locataire refusé (403) ou absent (404) est retiré, à l'étape « Locataire ».
- [x] Une panne se dit au-dessus des étapes, avec « Réessayer ».
- [x] Le choix n'écrit jamais un identifiant qu'aucune option ne nomme.

## Critères d'acceptation

- [x] AC1 — bien archivé, vendu, loué avec un bail en cours, ou supprimé : retiré avec ses montants, raison dite, le reste de la saisie gardé ; le brouillon enregistré ne le porte plus.
- [x] AC2 — bien « Loué » sans bail en cours : gardé, nommé, saisie et étape intactes.
- [x] AC3 — locataire refusé ou absent : retiré, le bien et les montants gardés.
- [x] AC4 — bien ou locataire illisible : rien n'est retiré, l'échec se dit, les envois restent fermés ; « Réessayer » les rouvre.
- [x] AC5 — au bailleur : le client de ses dossiers est gardé malgré le 403 de sa fiche ; un autre est retiré.

## Reste à faire

dire à la reprise que le locataire du brouillon n'est plus disponible, et séparer par agence la clé du brouillon `lease-new`

## Hors périmètre

- L'API, et le bail tiré d'une réservation, dont le bien et le locataire viennent d'elle.

## Notes d'implémentation

- La lecture du bien seul vit dans un composant monté au besoin (`BienDuBrouillon`) : le cas courant ne lit rien de plus.
- Le bien par défaut du formulaire est remis à « aucun » par la référence `bienChoisi`, mais celle des défauts reçus reste : sans elle, les montants vidés passaient pour une saisie et le bien suivant ne les remplissait pas.
- Ablations : identifiant rendu au sélecteur → 2 rouges ; 403 jugé sans attendre la liste du bailleur → 1 rouge ; montants non vidés → 5 rouges ; envois non fermés → 2 rouges.
