---
id: TCK-3029
title: "Gabarit des guides : MDX versionné, signé et daté, en français et en anglais"
status: done
phase: P1
family: front
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-12-01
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

- [x] Chargement MDX, routes, index des guides, gabarit, JSON-LD, sitemap, images de partage.
- [x] Un guide d'exemple (le premier des douze, en `fr` et `en`) pour éprouver le gabarit.
- [x] Une garde (test ou `scripts/check-guides.mjs`) : chaque guide a ses deux langues, sa signature, sa date, et ses
      liens internes mènent à des routes qui existent.

## Critères d'acceptation

- [x] AC1 — `/fr/guides/<slug>` est rendu serveur avec signature et date, JSON-LD `Article` valide.
- [x] AC2 — `/wo/guides/<slug>` rend 302 vers `/fr/guides/<slug>`.
- [x] AC3 — Retirer `reviewedBy` d'un guide fait échouer la garde ou le build, en nommant le fichier.

## Hors périmètre

- La rédaction des douze guides (TCK-3030).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

Relevé du 2026-12-01, et ce qui différait du ticket :

- **Dépendance** : `@mdx-js/mdx` (compilateur de référence, une dépendance directe ; `next-mdx-remote` l'embarque
  en plus d'`@mdx-js/react`) + `yaml` (en-tête, sans dépendance). La liste fermée est tenue **sur l'arbre, avant la
  compilation** (`gardeDuGuide`, `src/lib/guides/contenu.ts`) : expressions, `import`/`export`, attributs calculés
  ou étalés, toute balise hors de `Essentiel`/`AVerifier` (minuscules comprises : `<iframe>`, `<script>`), images,
  liens préfixés d'une langue ou hors de la surface publique. Une table de composants au rendu n'aurait refusé que
  la balise capitalisée inconnue.
- **Un seul chargeur** (`lireLesGuides`) pour les pages, le sitemap, l'image et la garde ; il lève en nommant le
  fichier. `generateStaticParams` de `/[locale]/guides/[slug]` l'appelle (exécuté au build, avant le rendu — doc de Next) :
  c'est ce qui doit faire échouer `next build` (non éprouvé par un build dans ce ticket). Un dossier de langue
  absent lève aussi (une image sans `content/guides/` ne sert pas des 404 en silence).
  Les deux langues d'un guide portent la même `updated` et le même `reviewedBy` (une relecture signe les deux ; le
  `lastmod` est une date).
- **En-tête** : `theme` ajouté (`louer|acheter|confiance|gerer`, les puces de l'index) ; `related` =
  `{ places: [/places/<ville>[/<quartier>]], guides: [slugs] }`.
- **Liens** : écrits SANS langue dans le MDX, la langue du guide est ajoutée au rendu. La garde admet
  `/places/<ville>[/<quartier>]` par sa FORME (TCK-3028 en parallèle ; l'existence d'un lieu est une donnée de
  l'API) ; les autres liens sont confrontés à l'arborescence `src/app/[locale]/(public)`.
- **JSON-LD** : `reviewedBy` n'a pas `Article` pour domaine dans schema.org (c'est `WebPage`) : le relecteur et
  `lastReviewed` sont sur `mainEntityOfPage` (`WebPage`), l'`Article` porte `author` (la rédaction, une
  `Organization`) et `dateModified`. Aucune `datePublished` (inconnue).
- **`wo`** : 302 dans `src/proxy.ts` (une page ne sait rendre que 307/308), ancrée sur le segment ; `hreflang` et
  sitemap par `PageIndexable.langues` et le 3ᵉ argument d'`alternatesPubliques` (`LANGUES_DES_GUIDES`).
- **Image** : `content/guides/` est lu par `fs` → `outputFileTracingIncludes` dans `next.config.ts` (sinon absent
  du `standalone`). Non éprouvé par un `next build` dans ce ticket.
- **Maquette** : le « pont vers l'indice » de l'index attend TCK-3032 (`/price-index` non servi) ; les annonces en
  fin de guide sont un lien vers la liste, pas des cartes (aucune requête d'annonces dans ce gabarit).
- **Guide d'exemple** `louer-a-dakar` (titre sans « avance » : le COCC dit seulement que le loyer se paie au terme
  convenu, art. 553) : articles du COCC lus dans le texte (édition consolidée non datée) ; la loi
  n° 2014-03 et le décret n° 2023-382 sont cités sans en reprendre de chiffre (texte du décret non lu). Sa relecture
  réelle par le porteur reste due (TCK-3030).

**Clôture (2026-12-01, vérifiée AC par AC avant la fusion de la PR #1732)** — AC1 : `/fr/guides/louer-a-dakar` rendu serveur avec `Article` (sondé) et `surface-des-guides.test.tsx` (signature, date) ; AC2 : mesuré `302 → /fr/guides/louer-a-dakar` depuis `/wo/…` ; AC3 : `garde-des-guides.test.ts`, refus nommant le fichier sans `reviewedBy`.
