---
id: TCK-3023
title: "Images de partage générées pour la fiche et les profils, et le générateur commun"
status: todo
phase: P2
family: front
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: [TCK-3028, TCK-3029]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, open-graph, decision-2026-11-28]
---
## Objectif utilisateur

Qu'un lien Takussan partagé sur WhatsApp, Facebook ou X montre ce qu'il désigne — le bien, l'agence, l'agent — et
non le seul logo ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) Contexte).

## Contrat de données

Existant : une seule image générée (`app/[locale]/(public)/opengraph-image.tsx`, le logo) ; la fiche utilise
`main_photo_url` en `og:image`. Données : fiche (`title`, `price`, `currency`, `rent_period`, quartier, ville, photo),
profils (nom, logo ou photo, note, nombre de biens).

## Direction UX / Artistique

Charte « Ancrage Local Contemporain » (`docs/design-guidelines.md`) : palette Lin, Bricolage/DM Sans. Lisible en
vignette WhatsApp (petite) : le prix et le quartier d'abord. Le générateur est réutilisable par les pages de lieu
(TCK-3028) et les guides (TCK-3029).

## Contraintes strictes (métier)

- 1200 × 630, poids raisonnable (WhatsApp ignore les images trop lourdes) ; les polices viennent du dépôt.
- Le prix s'affiche comme sur la fiche (XOF sans décimale, période de loyer) ; libellés par next-intl dans la langue
  de l'URL.
- Une image qui ne peut pas se générer (API en panne) retombe sur l'image du site, jamais sur une erreur.

## Delta à produire

- [ ] Générateur commun d'images de partage.
- [ ] Image par fiche, par agence, par agent ; `og:locale` sur la fiche.
- [ ] Tests : le contenu (prix, quartier) est celui de la fiche ; repli en panne.

## Critères d'acceptation

- [ ] AC1 — `og:image` de `/fr/properties/<slug>` désigne une image propre à ce bien, en 1200 × 630.
- [ ] AC2 — Le prix affiché dans l'image est celui de la fiche, dans la langue de l'URL.
- [ ] AC3 — API coupée : l'image de partage répond quand même (image du site).

## Hors périmètre

- Les images des lieux et des guides (dans leurs tickets, avec ce générateur).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
