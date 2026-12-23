---
id: TCK-3124
title: "Le sitemap et les tuiles n'annoncent une page de lieu que dans les langues où elle s'indexe"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-256--référencement-et-pages-de-lieu"
tags: [api, front, seo, lieux, pistes, adr-0141]
---

## Objectif utilisateur

Une personne qui cherche un quartier dans un moteur n'y trouve que des pages de lieu qui ont quelque chose
à lui dire dans sa langue.

## Contexte

Réf : **P256.01** du fichier de pistes. L'énumération du sitemap et les tuiles de la ville comptaient un texte
publié dans n'importe quelle langue ; la page ne compte que celui qu'elle sert.

## Décision du porteur (déléguée)

validé (délégué) — par langue : `GET /api/public/places` rend, pour chaque lieu, les langues où sa page est indexable, par la même règle que la page (texte publié dans la langue ou son repli français, ou au moins 3 annonces), et la source `quartiers-et-villes` du sitemap n'annonce la page du lieu que dans ces langues (`PageIndexable.langues`, comme les guides) ; les pages de contrat et de type gardent leurs trois langues ; `indexable` d'une tuile de quartier dans la ville suit la langue servie ; la page elle-même garde ses trois `hreflang` (ADR-0141 § 5)

## Contraintes strictes (métier)

- Une seule règle par langue (`PlaceText::localesServant()`), pour la page, le sitemap et les tuiles.
- Le front ne rejuge rien : il lit `indexable_locales`.

## Delta à produire

- [x] `PlaceText::localesServant()`, lue par `serviPour()`.
- [x] `GET /api/public/places` : `indexable_locales` par lieu ; `text_locales` inchangé.
- [x] Tuiles de quartier : `indexable` suit la langue de la requête.
- [x] Source `quartiers-et-villes` : `langues` de la page du lieu, facettes inchangées.
- [x] Tests dans `PublicPlaceTest` et `sitemap.route.test.ts`.

## Critères d'acceptation

- [x] AC1 — Texte `en` seul, sans annonce : `indexable_locales` vaut `["en"]`, et le sitemap n'annonce que `/en`.
- [x] AC2 — Texte `fr` seul, ou 3 annonces : les trois langues.
- [x] AC3 — Pour chaque langue, page, sitemap et tuile rendent le même verdict.

## Hors périmètre

- Les `hreflang` de la page elle-même, qui gardent les trois langues (ADR-0141 § 5).

## Notes d'implémentation

- `x-default` reste le français dans l'entrée du sitemap, même quand la page n'est annoncée qu'en anglais :
  c'est la règle d'`alternatesLangues`, que la décision garde.
- Ablations : filtre de langue des tuiles retiré → 1 rouge ; jugement par langue du sitemap retiré → 1 rouge ;
  `langues` absent de la source du front → 1 rouge.
- Les liens du fil d'Ariane et de « Quartiers de » lisent la ville en français : un quartier au seul texte
  anglais n'y reçoit donc plus de lien, même sous `/en`.
