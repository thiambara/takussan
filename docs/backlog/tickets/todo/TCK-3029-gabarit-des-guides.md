---
id: TCK-3029
title: "Gabarit des guides : MDX versionné, signé et daté, en français et en anglais"
status: todo
phase: P1
family: front
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-29
depends_on: [TCK-3021, TCK-3023]
blocks: [TCK-3030]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, guides, contenu, decision-2026-11-28]
---
## Objectif utilisateur

Qu'un acheteur de la diaspora ou un futur locataire trouve une réponse fiable et signée à ses questions (titre
foncier, bail, frais, arnaques), et de là les annonces qui lui conviennent ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 5).

## Contrat de données

Aucun endpoint. Les guides sont des fichiers MDX du dépôt, `takussan-web/content/guides/{fr|en}/{slug}.mdx`, avec un
frontmatter : `title`, `description`, `slug` commun aux deux langues, `author`, `reviewedBy`, `updated`, `related`
(lieux, autres guides).

## Direction UX / Artistique

**Maquette retenue par le porteur le 2026-11-29** (Q15), qui fait foi : **guide A, « La colonne de lecture »**
(`guide.tsx`, `GuideA`, `guide/a`) — une colonne de lecture longue, sommaire collant au bureau et repliable au
téléphone — **avec les encadrés « À vérifier » de C** (`GuideC`) : une liste de cases (visuelles, `aria-hidden`, sans
état) dans un encadré d'avertissement, au fil du texte. La « liste de vérification » à enregistrer de C n'est **pas**
reprise. **Index des guides** : la proposition unique (`IndexGuides`, `guides/a`) — un guide à la une, les thèmes en
puces, la grille des autres, un pont vers l'indice.

Les maquettes sont **locales, hors git** (`.git/info/exclude`) : sur le poste du porteur, `takussan-web/src/app/[locale]/(public)/playground/maquettes-seo/`, servies sous
`/fr/playground/maquettes-seo/<page>/<approche>?vue=double` (téléphone 390 et bureau côte à côte). Elles sont la
référence de fidélité, relevée à 360 et 1280 ; leur code n'est **jamais copié tel quel** (textes en dur, données
fictives) : le gabarit passe par next-intl, les primitives du design system et les données réelles.

Intention : lecture longue confortable au téléphone, sommaire repliable, la
signature et la date en tête (« Rédigé par…, relu par…, mis à jour le… »), des encadrés « À vérifier » et des liens vers
les pages de lieu et les annonces en fin d'article.

## Contraintes strictes (métier)

- Routes `/{langue}/guides` (index) et `/{langue}/guides/{slug}` ; `/wo/guides/…` → 302 vers `/fr/guides/…` ;
  `hreflang` `fr`, `en`, `x-default` seulement.
- Un guide sans `reviewedBy` ne se construit pas (le build échoue en le nommant).
- JSON-LD `Article` (auteur, relecteur, `dateModified`) + `BreadcrumbList` ; sitemap des guides avec `lastmod` =
  `updated` ; image de partage par guide.
- Le MDX ne peut pas exécuter de code arbitraire venu d'ailleurs : composants autorisés en liste fermée.

## Delta à produire

- [ ] Chargement MDX, routes, index des guides, gabarit, JSON-LD, sitemap, images de partage.
- [ ] Un guide d'exemple (le premier des douze, en `fr` et `en`) pour éprouver le gabarit.
- [ ] Une garde (test ou `scripts/check-guides.mjs`) : chaque guide a ses deux langues, sa signature, sa date, et ses
      liens internes mènent à des routes qui existent.

## Critères d'acceptation

- [ ] AC1 — `/fr/guides/<slug>` est rendu serveur avec signature et date, JSON-LD `Article` valide.
- [ ] AC2 — `/wo/guides/<slug>` rend 302 vers `/fr/guides/<slug>`.
- [ ] AC3 — Retirer `reviewedBy` d'un guide fait échouer la garde ou le build, en nommant le fichier.

## Hors périmètre

- La rédaction des douze guides (TCK-3030).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
