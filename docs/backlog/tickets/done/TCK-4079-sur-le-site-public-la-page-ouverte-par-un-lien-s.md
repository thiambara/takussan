---
id: TCK-4079
title: "Sur le site public, la page ouverte par un lien s'annonce et porte son nom"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  adr:
    - "docs/adr/0156-au-changement-de-page-la-coque-annonce-place-le-focus-et-rend-la-position.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-379--passer-dune-page-à-lautre-sur-le-site-public"
tags: [front, accessibilite, public, pistes]
---

## Objectif utilisateur

Une personne qui navigue au lecteur d'écran ou au clavier sait quelle page vient de s'ouvrir, et garde sa place quand la liste s'allonge.

## Contexte

Réf : **P379.01**, **P379.02**, **P379.03** du fichier de pistes. L'annonce de la page neuve ne valait que pour `/app` et `/super-admin` ; ailleurs, celle de Next lisait un titre vide ou un H1 caché.

## Décision du porteur (déléguée)

> L'annonce est rendue à la racine, pour toutes les pages, plutôt que coque par coque.
>
> Le titre entier est lu, « — Takussan » compris.

## Contraintes strictes (métier)

- ADR-0156, amendé le 2026-12-27 : une seule annonce, lue du titre de la page.
- Focus et position hors de `/app` : inchangés.

## Delta à produire

- [x] `AnnonceDeLaPage`, montée une fois dans la mise en page racine ; `ChangementDePage` ne garde que focus et position.
- [x] Titres de `/publish` et des parcours d'`/onboarding`.
- [x] `useFocusSurLaSuite` : « Voir N biens de plus » mène au premier bien ajouté.

## Critères d'acceptation

- [x] AC1 — Ouvrir la liste des biens d'une autre page → « Biens immobiliers à vendre — Takussan » dit une fois.
- [x] AC2 — `/publish` → titre « Publier votre bien — Takussan ».
- [x] AC3 — « Voir plus » au clavier → focus sur le premier bien ajouté.

## Hors périmètre

- Un passage avec un vrai lecteur d'écran.
