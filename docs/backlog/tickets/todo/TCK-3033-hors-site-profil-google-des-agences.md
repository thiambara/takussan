---
id: TCK-3033
title: "Hors-site : profil Google Business d'une agence en sameAs, et les actions de déploiement"
status: todo
phase: P2
family: full
estimate: S
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#2-agency"
tags: [seo, hors-site, agence, decision-2026-11-28]
---
## Objectif utilisateur

Que la fiche publique d'une agence soit reliée à son profil Google, et que Takussan existe hors de son propre site
(profil Google, presse, annuaires) ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 7).

## Contrat de données

- Migration `add_google_business_url_to_agencies` (spec `Agency.google_business_url`).
- `AgencyUpdateRequest` : règle `nullable|url:https|max:255` + hôte en liste fermée (`google.com`, `g.page`,
  `maps.app.goo.gl`, `business.google.com`) ; ressource publique de l'agence : le champ rendu.
- Front : champ dans les réglages de l'agence ; `sameAs` du JSON-LD `RealEstateAgent` de la fiche d'agence.

## Contraintes strictes (métier)

- Seul qui configure l'agence l'écrit (mêmes droits que `website`).
- Une URL hors de la liste d'hôtes est refusée en 422.

## Delta à produire

- [ ] Migration, règle, ressource ; tests `AgencyGoogleBusinessUrlTest`.
- [ ] Champ de la console, `sameAs` de la fiche ; test.
- [ ] Actions de déploiement (ADR-0127) : profil Google Business de Takussan en zone de service (Dakar et Petite-Côte,
      sans adresse) ; relation presse à la première publication de l'indice ; inscription aux annuaires locaux
      pertinents.

## Critères d'acceptation

- [ ] AC1 — Une agence avec une URL `https://g.page/…` l'expose en `sameAs` de sa fiche ; une URL `https://exemple.com`
      est refusée.
- [ ] AC2 — Les trois actions de déploiement existent et `check-actions-de-deploiement.mjs` est vert.

## Hors périmètre

- Les comptes sociaux de Takussan (TCK-3020, D-74).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
