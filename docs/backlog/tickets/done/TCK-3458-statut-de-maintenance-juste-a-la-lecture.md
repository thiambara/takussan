---
id: TCK-3458
title: "Le statut de maintenance est juste à l'instant où il est lu"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#60-maintenancewindow-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-294--ce-qui-continue-pendant-une-fenêtre-de-maintenance"
tags: [api, front, maintenance, cache, pistes]
---

## Objectif utilisateur

Une personne qui ouvre le site juste après la réouverture n'est plus envoyée vers l'écran de maintenance, ni laissée sans avis au début d'une fenêtre.

## Contexte

Réf : **P294.10** du fichier de pistes. `active` et `show_banner` étaient figés dans le cache de l'API, puis dans la copie du relais du front.

## Décision du porteur (déléguée)

> le statut de maintenance est juste à l'instant où il est lu : `MaintenanceService::status` garde en cache, 60 secondes comme aujourd'hui, la fenêtre et ses dates, et calcule à chaque lecture `active`, `show_banner` et `window` (nul une fois la fin passée), avec les règles actuelles ; le `max-age` de `GET /api/maintenance/status` reste de 60 secondes au plus, borné au prochain changement (début du bandeau, début ou fin de la fenêtre) ; le relais du front garde sa copie partagée de 60 secondes, mais recalcule ces trois champs et son `Cache-Control` depuis les dates reçues, et relaie tel quel un corps en échec ou illisible ; programmer ou annuler vide toujours le cache de l'API ; tests : statut lu avant la fin puis après, sans vider le cache → `active` et `show_banner` faux, `window` nul ; lu avant le début puis après → `active` vrai ; `max-age` borné à 10 s du début et de la fin ; relais, copie gardée passé la fin → `active` faux ; reste : laisser passer en `read_only` les trois routes de désabonnement (`notifications/digest/unsubscribe/{user}`, `saved-searches/{savedSearch}/unsubscribe`, `public/search-alerts/unsubscribe`), qui déroge à TCK-218, et le retard d'au plus la durée des copies quand la fenêtre est levée à la main

## Contrat de données

`GET /api/maintenance/status` : même corps ; seul le `max-age` peut descendre sous 60.

## Contraintes strictes

- Le statut reste gardé 60 secondes (TCK-218), et le bandeau garde ses règles.

## Delta à produire

- [x] `MaintenanceService::status` : le cache garde la fenêtre, le verdict se calcule à la lecture ; `statusMaxAge` borne `Cache-Control` au prochain changement.
- [x] Relais `api/maintenance/status` : `active`, `show_banner`, `window` et `Cache-Control` recalculés depuis les dates reçues.
- [x] Tests : `MaintenanceModeTest` et le test du relais.

## Critères d'acceptation

- [x] AC1 — Statut lu avant la fin puis après, sans vider le cache : `active` et `show_banner` faux, `window` nul.
- [x] AC2 — Lu avant le début puis après : `active` vrai ; avant le bandeau puis après : `show_banner` vrai.
- [x] AC3 — `max-age` de 10 à 10 s du bandeau, du début ou de la fin, de 60 loin de tout changement.
- [x] AC4 — Relais : une copie gardée passé la fin rend `active` faux ; un corps en échec ou illisible passe tel quel.

## Reste à faire

laisser passer en `read_only` les trois routes de désabonnement (`notifications/digest/unsubscribe/{user}`, `saved-searches/{savedSearch}/unsubscribe`, `public/search-alerts/unsubscribe`), qui déroge à TCK-218, et le retard d'au plus la durée des copies quand la fenêtre est levée à la main

## Notes d'implémentation

- La fenêtre en cache est rangée dans un tableau : `Cache::remember` ne garde pas un `null`, et l'absence de fenêtre est le cas courant. La clé `window` est celle de l'ancienne forme : une copie écrite avant le déploiement se lit encore.
- Le contrôleur prend un seul instant pour le corps et le `max-age` : un changement tombé entre deux lectures aurait donné une minute à un statut périmé.
- `generated_at` dit maintenant l'instant de la lecture par l'API, plus celui de la mise en cache.
- Les règles du bandeau existent donc deux fois, en PHP et dans le relais, qui renvoie à l'API en commentaire.
- Ablations : avant correctif → 4 rouges à l'API, 6 au relais ; fin de fenêtre ignorée à l'API → 1 rouge ; statut HTTP ignoré au relais → 1 rouge.
