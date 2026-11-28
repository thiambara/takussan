---
id: TCK-3019
title: "Socle SEO : la liste et l'accueil en cache partagé, la photo de la fiche préchargée au bureau"
status: todo
phase: P1
family: front
estimate: S
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
tags: [seo, front, perf, cache, decision-2026-11-28]
---
## Objectif utilisateur

Qu'un visiteur, et un robot, reçoivent l'accueil, la liste et la fiche vite et sans que chaque passage d'un robot
coûte un appel à l'API ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § Contexte).

## Contrat de données

Endpoints existants : `GET /api/public/properties/search`, `GET /api/public/properties/discovery`. Lus côté serveur
par `rechercherBiensPublics` (`takussan-web/src/lib/queries/public-search.ts`) et `decouverteDeLAccueil`
(`…/public-discovery.ts`), qui appellent `apiFetch` **sans aucune option de cache** (vérifié le 2026-11-28), alors que la
fiche lit dans un cache étiqueté (ADR-0052, 300 s).

## Contraintes strictes (métier)

- Un appel partagé ne porte ni l'IP ni l'agent du visiteur (`options.partage`, TCK-598/TCK-792) : une réponse mise en
  cache pour tous ne doit dépendre d'aucun en-tête propre au visiteur. Vérifier ce que `search` et `discovery`
  personnalisent (impressions sponsorisées comptées par visiteur, `near_city`) avant de les partager — ce qui est
  personnel reste hors du cache.
- La langue fait partie de la clé de cache.
- Le repli « API en panne → `null` → le client reprend » (TCK-432) reste intact.

## Delta à produire

- [ ] Cache de données Next (durée courte, étiquette) sur la recherche publique et la découverte de l'accueil, aux
      conditions ci-dessus ; la durée est un choix argumenté dans les notes.
- [ ] La photo principale de la fiche est l'image prioritaire au bureau comme au téléphone (aujourd'hui seule la
      galerie du téléphone la précharge, `PropertyGalleryMosaic.tsx`).
- [ ] Tests : la clé de cache contient la langue ; un appel partagé ne transmet pas l'IP du visiteur ; la mosaïque du
      bureau marque sa première image prioritaire.

## Critères d'acceptation

- [ ] AC1 — Deux rendus successifs de `/fr/properties?city=Dakar` dans la durée du cache ne font qu'un appel à l'API
      (mesuré, par exemple par un compteur sur le serveur de test).
- [ ] AC2 — Les impressions sponsorisées restent comptées comme avant (aucune régression de TCK-792), prouvé par test.
- [ ] AC3 — Au bureau (1280), la première photo de la fiche est chargée avec la priorité haute (`fetchpriority` ou
      préchargement dans le `<head>`).

## Hors périmètre

- Les pages de lieu (TCK-3028), qui suivront le même patron.
- Un cache HTTP de CDN devant le front.

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
