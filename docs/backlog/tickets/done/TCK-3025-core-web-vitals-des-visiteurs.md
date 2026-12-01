---
id: TCK-3025
title: "Core Web Vitals des vrais visiteurs, agrégés par gabarit et lus dans la console"
status: done
phase: P2
family: full
estimate: M
wave: 100
created: 2026-11-28
updated: 2026-12-01
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#139-webvitalsample-"
tags: [seo, perf, mesure, back, front, super-admin, decision-2026-11-28]
---
## Objectif utilisateur

Que le porteur voie ce que vivent réellement les visiteurs du site public — souvent au téléphone, sur des données
mobiles chères — page par page ([ADR-0141](../../../adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md) § 6).

## Contrat de données

- Migration `create_web_vital_samples_table` ; modèle `App\Models\WebVitalSample` (spec : `WebVitalSample`).
- `POST /api/public/web-vitals` : `PublicWebVitalController@store`, `StoreWebVitalRequest` (gabarit, métrique, valeur,
  note, appareil, connexion, langue — listes fermées), `throttle` dédié ; jamais d'IP, d'agent ni d'URL stockés.
- `GET /api/admin/web-vitals` : `AdminWebVitalController@index`, 75ᵉ centile par gabarit × métrique × appareil sur 7
  et 28 jours, capacité de lecture de la plateforme existante à identifier.
- Commande `web-vitals:prune` (quotidienne, > 90 jours).

## Direction UX / Artistique

Console super-admin : un tableau dense, une ligne par gabarit, LCP / INP / CLS en p75 avec leur note (bon, à
améliorer, mauvais) au téléphone et au bureau. Pas de graphique au premier lot.

## Contraintes strictes (métier)

- Aucun identifiant de visiteur ; l'envoi part par `sendBeacon`, échantillonné si le volume l'exige (taux en
  configuration).
- Le front n'envoie que depuis la surface publique.

## Delta à produire

- [x] API : migration, modèle, deux contrôleurs, FormRequest, purge planifiée ; tests `PublicWebVitalTest` (validation,
      rien d'identifiant stocké, limite), `AdminWebVitalTest` (p75, capacité).
- [x] Front : rapport des métriques (`web-vitals`) depuis le site public ; page de la console.
- [x] `docs/models-spec.md` : rien à ajouter (déjà spécifié) ; vérifier l'écart par `/sync-specs`.

## Critères d'acceptation

- [x] AC1 — Un envoi avec une métrique ou un gabarit hors liste est refusé en 422.
- [x] AC2 — La table ne contient ni IP, ni agent, ni URL après un envoi (prouvé par test sur les colonnes).
- [x] AC3 — L'agrégat rend le 75ᵉ centile exact d'un jeu connu.

## Hors périmètre

- Les alertes sur seuil.

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

Re-mesuré le 2026-11-28 avant d'implémenter ; ce qui différait du ticket :

- **La « capacité de lecture de la plateforme existante » est un geste, pas une `Capability`** : `PlatformAbility::ReportsView`
  (`platform.reports.view`, tout niveau d'opérateur), posé par `platform-can:` sur le groupe des rapports de `routes/api/admin.php`.
- **La dépendance `web-vitals` n'est pas ajoutée** : `next/web-vitals` (`useReportWebVitals`) embarque déjà la bibliothèque
  (`next/dist/compiled/web-vitals`, sans types publiés : le rappel est typé à la main, `MesureRapportee`).
- **La route publique vit HORS du groupe `public`** : celui-ci porte `throttle:public-read` (90/min), que les balises (jusqu'à cinq
  par page vue) videraient. Limiteur dédié `public-web-vitals`, 60/min par visiteur (clé en cache, jamais en table).
- **L'échantillonnage se fait à l'API** (`config/web-vitals.php`, `WEB_VITALS_SAMPLE_RATE`, 1 par défaut) : la configuration
  transmise au navigateur est une liste fermée (`scripts/check-front-env-keys.mjs`), et c'est le volume de lignes qui pèse.
- **Le centile est continu** (`percentile_cont(0.75)`, interpolation linéaire), en une requête (7 jours = `FILTER` sur 28) ;
  ablation : `percentile_disc` rend 300 au lieu de 325 sur le jeu de l'AC3.
- **La surface publique** se juge par `cheminMesurable()` de TCK-3024 (`src/lib/mesure-audience/chemins.ts`), sur la page
  d'ARRIVÉE du document (entrée `navigation`) et sur la page courante : un LCP de `/app` rapporté après une navigation douce
  vers `/fr`, ou un CLS parti depuis `/app`, se taisent. Les mesures `soft-navigation` sont écartées. Le gabarit se lit sur
  la page d'arrivée ; `/agencies` et `/agents` (annuaires) comptent en `other`, leurs fiches en `agency`/`agent`.
- **Appareil** : téléphone sous 1024 px (`lg`, le seuil de la `Navbar` publique), bureau au-delà.
- Console : `/super-admin/web-vitals`, entrée « Vitesse du site » du groupe « Vue d'ensemble », même geste.

**Clôture (2026-12-01, vérifiée AC par AC avant la fusion de la PR #1731)** — AC1 `PublicWebVitalTest::test_un_champ_hors_liste_est_refuse_en_422` ; AC2 `…::test_ni_ip_ni_agent_ni_url_ne_sont_stockes_apres_un_envoi` et `…::test_la_table_ne_porte_aucune_colonne_d_identifiant` ; AC3 le 75ᵉ centile du jeu connu (ablation `percentile_disc` → 300 au lieu de 325, notes).
