---
id: TCK-3027
title: "Console super-admin : rédiger par l'IA, relire, signer et publier les textes de lieu"
status: todo
phase: P1
family: full
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-11-28
depends_on: [TCK-3026]
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
    - "docs/features.md#211-socle-ia"
  models:
    - "docs/models-spec.md#137-placetext-"
tags: [seo, super-admin, ia, places, decision-2026-11-28]
---
## Objectif utilisateur

Que le porteur et l'équipe produisent des textes de ville et de quartier utiles, en français et en anglais, sans
jamais publier un texte que personne n'a relu ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 5).

## Contrat de données

- `GET/PUT /api/admin/places/{type}/{id}/texts/{locale}` : `AdminPlaceTextController` (`show`, `update`),
  `UpdatePlaceTextRequest` (`intro` ≤ 320, `body` Markdown restreint, `author_name`) ; capacité de la plateforme qui
  modère le référentiel (celle d'ADR-0109 pour la photo).
- `POST /api/admin/places/{type}/{id}/texts/{locale}/draft` : brouillon rédigé par le socle IA (§2.11) à partir des
  données du lieu (nom, ville, compteurs, prix médians si publiés) — **jamais publié par cette route**.
- `POST …/publish` et `POST …/unpublish` : la publication pose `reviewed_by_id` = l'appelant, `reviewed_at`,
  `published_at` ; journalisées.
- IndexNow notifié à la publication (service de TCK-3021 s'il est livré, sinon point d'accroche nommé).

## Direction UX / Artistique

Dans la page du quartier de la console, à côté de la photo : deux onglets FR / EN, un éditeur de texte simple avec
aperçu, un bouton « Rédiger un brouillon », un état clair (brouillon / publié, par qui, quand), « Publier » qui dit
« Vous signez ce texte en tant que relecteur ».

## Contraintes strictes (métier)

- Publier exige une relecture humaine explicite ; le brouillon de l'IA n'est qu'un brouillon.
- Le prompt du brouillon interdit d'inventer des faits non fournis (prix, équipements, sécurité) ; il ne cite que les
  données passées.
- Pas d'onglet wolof (pause).

## Delta à produire

- [ ] API : contrôleur, FormRequests, routes admin, appel au socle IA ; tests `AdminPlaceTextTest` (capacité, brouillon
      jamais publié, publication signée, dépublication, journal).
- [ ] Front : section de la console.

## Critères d'acceptation

- [ ] AC1 — Un brouillon généré n'est pas servi par `GET /api/public/places/…`.
- [ ] AC2 — Après « Publier », le texte est servi et porte le relecteur et la date.
- [ ] AC3 — Un compte sans la capacité reçoit 403 sur chaque route.

## Hors périmètre

- La rédaction en masse des ~800 quartiers (une campagne, pas une fonctionnalité).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
