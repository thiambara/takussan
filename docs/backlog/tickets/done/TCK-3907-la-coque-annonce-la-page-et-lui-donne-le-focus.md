---
id: TCK-3907
title: "Au changement de page, la coque annonce la page et lui donne le focus après un choix dans le menu"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  adr:
    - "docs/adr/0156-au-changement-de-page-la-coque-annonce-place-le-focus-et-rend-la-position.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md"
tags: [front, console, accessibilite, pistes]
---

## Objectif utilisateur

La personne qui écoute son écran sait quelle page vient de s'ouvrir, et qui navigue au clavier y arrive tout de suite.

## Contexte

Réfs : **P337.02** et **P337.05** du fichier de pistes. La règle est celle d'ADR-0156, §§ 1 et 2.

## Décision du porteur

- P337.02 : « ADR-0156 § 1 : une région polie, tenue par une seule brique que montent les deux coques, dit le titre une fois le chemin changé et le titre neuf arrivé ; elle se tait si Next vient de dire ce même titre, ne dit jamais la page quittée, et ne parle pas pour un filtre ; le commentaire de `RouteSkeleton` est corrigé ; tests : titre arrivé après le squelette → une seule annonce, la bonne ; titre déjà dit par Next → rien de plus ; à livrer avec P337.05 »
- P337.05 : « ADR-0156 § 2 : après un choix dans la colonne, la palette ou le tiroir, le focus va au `<main>` une fois la page neuve rendue, sans défilement ; jamais pour un onglet, un filtre ou un lien ouvert dans un autre onglet du navigateur, ni si la page ou la personne l'a déjà placé ; tests : un par voie d'arrivée ; à livrer avec P337.02 »

## Contrat de données

Aucun appel neuf.

## Direction UX / Artistique

Aucun texte neuf, rien de visible : la région est hors écran, et le `<main>` garde son anneau de focus actuel.

## Contraintes strictes (métier)

- Un changement d'espace depuis la palette n'est pas un choix de page.

## Delta à produire

- [x] `changement-de-page/ChangementDePage.tsx`, montée par `AppShell` et `SuperAdminShell`.
- [x] La colonne, la palette, le tiroir et le Menu du téléphone disent à la coque qu'une page est choisie.
- [x] Le commentaire de `RouteSkeleton`.

## Critères d'acceptation

- [x] AC1 — titre arrivé après le squelette : une seule annonce, la bonne.
- [x] AC2 — titre déjà dit par Next : rien de plus ; un filtre : rien.
- [x] AC3 — page choisie dans la colonne, la palette, le tiroir ou le Menu : focus au `<main>`, dans les deux coques.
- [x] AC4 — un lien de la page, un onglet, un clic qui ouvre ailleurs, un focus déjà déplacé : le focus ne bouge pas.
- [x] AC5 — une montée de version de Next qui change son annonceur fait rougir un test.

## Hors périmètre

- La position au retour (P337.03).
- Une écoute avec un vrai lecteur d'écran, qu'ADR-0156 laisse à une personne.

## Notes d'implémentation

- La page neuve se reconnaît à sa balise `<title>`, pas à son texte : deux fiches peuvent porter le même titre.
- Next dit le H1 quand le titre manque encore : au banc, « Journal d'audit » par lui, puis le titre entier par la coque.
- Le Menu de la console rendait le focus à son bouton le temps que la page arrive : `finalFocus` l'en empêche.
- Ablations : crochet du focus retiré → 7 rouges ; crochet de l'annonce débranché → 7 ; comparaison avec Next retirée → 2 ; reconnaissance par la balise retirée → 1 ; `finalFocus` retiré → 1.
