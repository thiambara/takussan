---
id: TCK-3022
title: "Bien sorti du public : 410 après 30 jours ; ancien slug d'agence ou de bien redirigé en 301"
status: done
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

**Re-mesuré le 2026-11-28 (ce qui différait du relevé du ticket) :**

- **Aucune date fiable de sortie du public** : `archived_at` ne date que l'archivage, `updated_at` bouge à chaque
  écriture. D'où `properties.left_public_at` (migration `2026_11_28_100000`), posée/effacée par `Property::booted()`
  (`saving` note `isOnline()` en base, `saved` le relit) — seulement quand l'écriture touche une colonne de
  `conditionsEnLigne()` (`status`, `published_at`, `visibility`, `is_test`, `agency_id`). Reprise : un bien loué, vendu
  ou retiré prend son `updated_at` (borne haute : le 410 ne peut qu'arriver plus tard que dû). Le statut de l'agence
  n'écrit pas le bien : une suspension ne date rien (`/status` rend alors 404, `EtatPublicDuBien` exigeant l'agence
  active) et une réactivation laisse une date périmée que `/status` ignore (`available` n'est jamais `gone`).
- Écrivains de statut relus : tous passent par Éloquent (`PUT …/status`, `PATCH`, lots, Radar) ; aucun `toBase()`,
  `saveQuietly` ni `DB::table('properties')` n'écrit `status`. Les seeders (`withoutEvents`) ne datent rien : la reprise
  de la migration couvre l'existant. Une copie (`replicate()`) repart sans date (crochet `creating`).
- **Archiver par l'application rend déjà 404 sur `/status`** (`PropertyPublication::archivedAttributes()` efface
  `published_at` et passe en privé) : `withdrawn` n'est atteint que par la maintenance et l'indisponibilité.
- **Le slug d'un bien ne change jamais** : aucune règle `slug` dans `StorePropertyRequest`/`UpdatePropertyRequest`,
  seul le crochet `creating` l'écrit. Pas de `properties.former_slugs`.
- `gone` (30 jours, `EtatPublicDuBien::JOURS_AVANT_LE_DEPART`) est calculé par l'API et rendu par `/status` avec
  `left_public_at` ; `?similar=0` saute le calcul des similaires (la question du proxy).

**410 : par le proxy, la page inchangée.** `NextResponse.next({ status: 410 })` laisse la page se rendre et sort en
410 — mesuré sur une page de sonde hors de l'arbre, Next 16.4.6, `next dev --webpack` et `next build` + `next start` :
410, corps présent. Le proxy ne questionne l'API que pour un document `/{locale}/properties/{slug}` (ni RSC, ni
préchargement), mémoïse 5 min par processus (un bien remis en ligne peut répondre 410 jusqu'à 5 min) et laisse passer
toute panne. `proxy` est devenu `async` : les appels des tests du proxy (`proxy.test.ts`, `proxy.noindex.test.ts`,
`sw.js/__tests__/route.test.ts`) sont passés en `await`, sans changement d'assertion.

**Écart à AC3 : 308, pas 301.** `permanentRedirect` est le seul code permanent que Next rende depuis une page ; un 301
exigerait un appel à l'API dans le proxy pour chaque fiche d'agence. Même choix que la fiche d'agent (TCK-2519).
Les anciens slugs : `agencies.former_slugs` (jsonb, migration `2026_11_28_100100`), écrits par `Agency::booted()`
(`updating`) ; `show()` cherche le slug courant puis `former_slugs` sous les mêmes filtres publics ; l'unicité contre
les anciens slugs d'une autre agence est vérifiée par `AgencyUpdateRequest`, seul chemin qui accepte un slug saisi.

**Tests** : ADR-0140 — les cas d'agence vont dans `AgencySlugAfterUpgradeTest` (le module du slug d'agence), pas dans
un `PublicAgencySlugRedirectTest` neuf ; ceux du bien dans `PublicPropertyStatusTest`.
