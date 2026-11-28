---
id: TCK-3022
title: "Bien sorti du public : 410 après 30 jours ; ancien slug d'agence ou de bien redirigé en 301"
status: todo
phase: P1
family: full
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
    - "docs/features.md#12-recherche--découverte-publique"
  models:
    - "docs/models-spec.md#3-property"
tags: [seo, front, back, http, decision-2026-11-28]
---
## Objectif utilisateur

Qu'un lien vers une annonce terminée mène encore à des biens semblables pendant un temps, puis que les moteurs
l'oublient proprement ; et qu'un lien vers une agence qui a changé d'adresse arrive à la bonne page ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 4).

## Contrat de données

- Existant : `GET /api/public/properties/{slug}/status` (`rented`, `sold`, `withdrawn`, `available`, et des
  similaires — `App\Services\Property\EtatPublicDuBien`). La page « plus disponible » est servie en 200 `noindex`
  sans limite de temps (`bien-retire.tsx`, TCK-598).
- **À mesurer** : existe-t-il une date fiable de sortie du public ? Sinon, migration
  `add_left_public_at_to_properties` (timestamp nullable), posée par un observateur quand le bien quitte le prédicat
  public (`scopePublic`, ADR-0097) et effacée quand il y revient ; rendue par `/status` en `left_public_at`.
- Existant : le slug d'une agence s'édite une fois (TCK-1004, `Agency::SLUG_CHANGED_AT`). **À mesurer** : le slug d'un
  bien peut-il changer (l'observateur `PropertyPublicCacheObserver` gère le cas) ? Les anciens slugs se gardent dans
  `agencies.former_slugs` (et `properties.former_slugs` si un slug de bien change), jsonb, sur le patron de
  `geo_neighborhoods.former_names` ; `GET /api/public/agencies/{slug}` rend `canonical_slug` comme le fait l'agent
  (TCK-2519).

## Contraintes strictes (métier)

- 30 jours **à compter de la sortie du public** ; avant, la page actuelle inchangée (avec « M'alerter », TCK-2515).
- Le 410 garde un corps utile (biens similaires, recherche du quartier). Next ne rend pas 410 depuis une page : passer
  par le proxy (`src/proxy.ts`) ou un gestionnaire de route, choix argumenté dans les notes.
- Un ancien slug ne peut pas être repris par une autre agence tant qu'il redirige (unicité vérifiée à l'écriture).

## Delta à produire

- [ ] API : date de sortie du public (si absente), `former_slugs` d'agence (et de bien si besoin), `canonical_slug`
      rendu ; tests `PublicPropertyStatusTest`, `PublicAgencySlugRedirectTest`.
- [ ] Front : 410 après 30 jours avec corps ; 301 vers le slug canonique d'agence (et de bien) ; tests.
- [ ] `features.md` §1.2 : la ligne « Bien loué, vendu ou retiré » renvoie à ce ticket (par `/sync-specs`).

## Critères d'acceptation

- [ ] AC1 — Un bien sorti depuis 29 jours rend 200 `noindex` ; depuis 31 jours, 410 avec les similaires dans le HTML.
- [ ] AC2 — Un bien redevenu public rend sa fiche en 200, quelle que soit sa date de sortie passée.
- [ ] AC3 — `/fr/agencies/<ancien-slug>` rend 301 vers `/fr/agencies/<slug>` ; un slug jamais porté rend 404.

## Hors périmètre

- Les quartiers fusionnés (TCK-3028).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
