---
id: TCK-3027
title: "Console super-admin : rédiger par l'IA, relire, signer et publier les textes de lieu"
status: done
phase: P1
family: full
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-12-01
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

- [x] API : contrôleur, FormRequests, routes admin, appel au socle IA ; tests `AdminPlaceTextTest` (capacité, brouillon
      jamais publié, publication signée, dépublication, journal).
- [x] Front : section de la console.

## Critères d'acceptation

- [x] AC1 — Un brouillon généré n'est pas servi par `GET /api/public/places/…`.
- [x] AC2 — Après « Publier », le texte est servi et porte le relecteur et la date.
- [x] AC3 — Un compte sans la capacité reçoit 403 sur chaque route.

## Hors périmètre

- La rédaction en masse des ~800 quartiers (une campagne, pas une fonctionnalité).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

Livré le 2026-11-28 (arbre partagé du lot 2, branche `feat/seo-reference-lot-2`).

**Re-mesuré avant d'implémenter — ce qui différait du ticket :**

- **Il n'y a pas de « page du quartier » dans la console** : `/super-admin/geo` liste les quartiers approuvés
  (`PhotosDeQuartiers`), une ligne par quartier avec sa photo. La section « Textes » s'y ouvre par un bouton, à côté
  de la photo (`TextesDuLieu`). **Aucune page de ville** n'existe dans la console : l'API sert les villes
  (`/api/admin/places/city/{id}/…`, testé), sans écran pour l'instant.
- **Une seule ligne par (lieu, langue)** (`place_texts_place_locale_unique`) : un texte publié modifié en place aurait
  été servi sous la signature de qui a relu l'ancien. **Toute écriture du contenu (`PUT`, `draft`) remet la ligne en
  brouillon** (`published_at`, `reviewed_by_id`, `reviewed_at` à nul), journalisé (`place_text_returned_to_draft`) et
  notifié à IndexNow si elle était publiée. Écart au ticket, assumé : le texte quitte le site jusqu'à la relecture
  suivante.
- **Les prix médians** : `MarketIndexSnapshot` (TCK-3031) n'existait pas au relevé. Le brouillon n'envoie **aucun
  prix** (`prix: null`) ; le point d'accroche est `BrouillonDeTexteDeLieu::prixPublies()`. Le prompt `places.texte/v1`
  lit déjà `prix` nul ou fourni (les prompts sont figés).
- **IndexNow** : `App\Services\Seo\IndexNow` (TCK-3021) est livré ; appelé par le job `NotifierLaPageDuLieu`
  (`afterCommit`), chemin `/places/{ville}[/{quartier}]` construit par `SlugPublicDeLieu`, décliné en `/fr`, `/en`, `/wo`.
- **L'appel au modèle se fait dans la requête**, comme le message d'accord du Radar (`RadarConsentMessage`,
  `REQUEST_BUDGET_SECONDS = 40`) : `PlaceTextDraft::timeout()` partage 40 s entre les maillons ; le relais du BFF
  accorde à cette seule route le délai des fichiers (90 s).
- **Publier signe la version LUE** : `POST …/publish` exige `updated_at` (`PublishPlaceTextRequest`) et rend 409
  `place_text.changed` si le texte a changé depuis l'écran du relecteur (autre onglet, autre opérateur). Ajout au ticket.
- **L'entrée du modèle** : nom, ville, **région** (ajoutée : donnée du référentiel), compteurs d'annonces en ligne,
  `prix: null`. Aucun nom de quartier pour une ville (une liste tronquée aurait été arbitraire), aucune description de
  ce que le site permet : le prompt l'interdit.
- Capacité : celle de la photo (ADR-0109) — `super_admin` par le refus par défaut d'`EnsureSuperAdmin`, sans
  `platform-can` ; l'usage IA déclare `platform.settings.manage` (super-admin seul), comme `search.variantes`.

**Livré.** API : `AdminPlaceTextController` (`show`, `update`, `draft`, `publish`, `unpublish`),
`UpdatePlaceTextRequest` (`intro` ≤ 320, `body` ≤ 6 000 en Markdown restreint — règle `MarkdownRestreint`, `author_name`
≤ 120), `AdminPlaceTextResource`, usage `places.texte` (`PlaceTextDraftUsage`, agent `PlaceTextDraft`, rôle
`redaction`, classe `publique`, plafond 2 $/jour, sans cache) et `BrouillonDeTexteDeLieu` (entrée : nom, ville,
région, quartiers approuvés d'une ville, compteurs d'annonces en ligne ; la sortie est relue par les règles de la
saisie, rien n'est écrit si elle ne passe pas), journal `activity('Admin')` (`place_text_published`,
`place_text_unpublished`, `place_text_returned_to_draft`), routes `routes/api/admin-places.php` (`{locale}` = `fr|en`,
`wo` en 404). Front : `TextesDuLieu` (onglets FR/EN, éditeur, aperçu sans HTML injecté, brouillon, publier qui dit
« Vous signez ce texte en tant que relecteur », dépublier ; « Publier » indisponible tant qu'il reste des changements
non enregistrés), `lib/places/markdown-restreint.ts` (réutilisable par la page publique, TCK-3028).

**Preuves.** `AdminPlaceTextTest` (36 tests) ; ablations : retirer la remise en brouillon → 2 rouges ; faire publier
la route du brouillon → 3 rouges ; retirer `publie()` de `PlaceText::serviPour` → 5 rouges (AC1) ; retirer le refus
`place_text.changed` → 1 rouge ; retirer `super-admin` des routes → 3 rouges (AC3) ; côté front, rendre « Publier »
actif sur une saisie non enregistrée → 1 rouge, démonter la section de `PhotosDeQuartiers` → 1 rouge. Restaurations par `cp`, md5 comparés.

**Clôture (2026-12-01, vérifiée AC par AC avant la fusion de la PR #1731)** — AC1 `AdminPlaceTextTest::test_ac1_*` (5 tests) ; AC2 `…::test_ac2_publier_signe_au_nom_de_l_appelant_et_le_texte_est_servi`, et rendu de la signature vu au navigateur le 2026-12-01 sur `/fr/places/dakar/mermoz` ; AC3 ablation « `super-admin` retiré des routes » → 3 rouges (notes).
