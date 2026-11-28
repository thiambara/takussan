---
id: TCK-3025
title: "Core Web Vitals des vrais visiteurs, agrégés par gabarit et lus dans la console"
status: todo
phase: P2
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

- [ ] API : migration, modèle, deux contrôleurs, FormRequest, purge planifiée ; tests `PublicWebVitalTest` (validation,
      rien d'identifiant stocké, limite), `AdminWebVitalTest` (p75, capacité).
- [ ] Front : rapport des métriques (`web-vitals`) depuis le site public ; page de la console.
- [ ] `docs/models-spec.md` : rien à ajouter (déjà spécifié) ; vérifier l'écart par `/sync-specs`.

## Critères d'acceptation

- [ ] AC1 — Un envoi avec une métrique ou un gabarit hors liste est refusé en 422.
- [ ] AC2 — La table ne contient ni IP, ni agent, ni URL après un envoi (prouvé par test sur les colonnes).
- [ ] AC3 — L'agrégat rend le 75ᵉ centile exact d'un jeu connu.

## Hors périmètre

- Les alertes sur seuil.

**Re-mesurer chaque affirmation de ce ticket avant d'implémenter** (relevé du 2026-11-28, par lecture, rien exécuté), et écrire ce qui différait dans les notes.

## Notes d'implémentation

_(à remplir par implementing-specs)_
