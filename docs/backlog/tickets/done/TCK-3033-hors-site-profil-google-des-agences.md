---
id: TCK-3033
title: "Hors-site : profil Google Business d'une agence en sameAs, et les actions de déploiement"
status: done
phase: P2
family: full
estimate: S
wave: 100
created: 2026-11-28
updated: 2026-12-01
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

- [x] Migration, règle, ressource ; tests `AgencyGoogleBusinessUrlTest`.
- [x] Champ de la console, `sameAs` de la fiche ; test.
- [x] Actions de déploiement (ADR-0127) : profil Google Business de Takussan en zone de service (Dakar et Petite-Côte,
      sans adresse) ; relation presse à la première publication de l'indice ; inscription aux annuaires locaux
      pertinents.

## Critères d'acceptation

- [x] AC1 — Une agence avec une URL `https://g.page/…` l'expose en `sameAs` de sa fiche ; une URL `https://exemple.com`
      est refusée.
- [x] AC2 — Les trois actions de déploiement existent et `check-actions-de-deploiement.mjs` est vert.

## Hors périmètre

- Les comptes sociaux de Takussan (TCK-3020, D-74).

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

Livré le 2026-11-28 (lot 2 du référencement).

**Re-mesuré avant d'implémenter — ce qui différait du ticket :**

- « Ressource publique de l'agence » : la fiche publique ne passe **pas** par `AgencyResource`.
  `GET /api/public/agencies/{slug}` construit son tableau à la main dans `PublicAgencyController::show` ; c'est lui
  que lit `jsonLdAgence`. Le champ y est ajouté (absent quand vide ou hors liste), et `AgencyResource` le rend aussi
  (`whenHas`) pour la relecture de la console (`$queryFields`, `AGENCY_ADMIN_FIELDS`).
- Liste d'hôtes : le ticket en cite quatre, `models-spec` trois. C'est équivalent : `business.google.com` est un
  sous-domaine de `google.com`, que la règle admet (`*.google.com`). Code : `google.com` et ses sous-domaines,
  `g.page` et `maps.app.goo.gl` exactement.
- Le JSON-LD de la fiche d'agence est celui de TCK-435 (`jsonld-profil.ts`), pas de TCK-3020 (`jsonld-site.ts`, le
  `sameAs` de l'`Organization`).

**Ce qui est livré :**

- API : migration `2026_11_28_500000_add_google_business_url_to_agencies` (`string(255)` nullable) ; règle
  `App\Rules\ProfilGoogleBusiness` (hôte lu par expression sur la chaîne : ni identifiants, ni port, ni barre
  inverse, `https://` seul) ; `AgencyUpdateRequest` (`nullable|string|url:https|max:255` + la règle, mêmes droits que
  `website` : `configure`) ; la fiche publique **rejuge** la valeur à la lecture.
- Front : `src/lib/profil-google.ts` (`estUnProfilGoogle`, jumeau de la règle PHP), utilisé par le schéma zod de la
  console et par `jsonLdAgence`, qui n'émet `sameAs` que pour une adresse admise. Champ « Profil Google de l'agence »
  dans « Identité et contact », masqué pour une agence `individual` (pas de fiche publique d'agence).
- Trois actions de déploiement (`type: externe`, préproduction `sans-objet`) : profil Google Business de Takussan,
  presse autour de l'indice, annuaires locaux.

**Ablations** (restaurées par `cp`, md5 comparé) : la règle retirée de `AgencyUpdateRequest` → 8 rouges sur 13 cas
refusés (les 5 autres tiennent par `url:https`/`max`) ; le rejugement retiré du contrôleur public → 1 rouge ; le
prédicat retiré de `jsonLdAgence` → 13 rouges ; le prédicat retiré du schéma zod → 1 rouge.

**Clôture (2026-12-01, vérifiée AC par AC avant la fusion de la PR #1731)** — AC1 `AgencyGoogleBusinessUrlTest::test_ac1_*` (2 tests) ; AC2 les trois fichiers de `docs/deploiement/actions/` du ticket, `check-actions-de-deploiement.mjs` vert dans `repo-ci` de la PR #1731.
