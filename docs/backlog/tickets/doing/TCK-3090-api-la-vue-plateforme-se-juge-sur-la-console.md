---
id: TCK-3090
title: "API — la vue plateforme du super-admin se juge sur la console (`agitEnConsole()`), plus sur le compte"
status: doing
phase: P1
family: applicatif
estimate: L
wave: null
created: 2026-12-16
updated: 2026-12-16
depends_on: []
blocks: [TCK-3091]
spec_refs:
  features:
    - docs/features.md#22-rôles--permissions
    - docs/features.md#29-administration--configuration
  models: []
tags: [back, securite, isolation, super-admin, porteur]
---

## Objectif utilisateur

Qu'un super-admin connecté à `/app` n'y voie et n'y modifie que ce que ses propres profils lui ouvrent,
la vue de toutes les agences restant réservée à la console `/super-admin` ([ADR-0144](../../../adr/0144-le-super-admin-n-a-la-vue-plateforme-que-dans-la-console.md)).

## Constat (mesuré le 2026-12-16, base de développement)

`GET /api/properties` rend 572 biens au super-admin (toute la base hors archivés) contre 209 à l'admin de
l'agence 1 ; 572 encore quand le super-admin a un profil d'admin de l'agence 1 actif. Même écart sur
`customers`, `leases`, `property-visits`, `tasks`, `reviews`, `bookings`, `invoices`, `payouts`,
`properties/moderation`. Cause : 308 appels de `isSuperAdmin()` hors `/api/admin` lus comme « tout rendre »,
et `Gate::before`.

## Delta

1. `App\Support\Plateforme\ConsoleCourante` + `User::agitEnConsole()` (ADR-0144 § 1).
2. `Gate::before` et `MembershipCapabilityResolver::resolvePlatform()` ne valent que sous `agitEnConsole()`.
3. Tous les appels de `isSuperAdmin()` qui ouvrent une exception à la frontière d'agence passent à
   `agitEnConsole()` ; `isSuperAdmin()` ne reste que pour l'identité (ADR-0144 § 3), recensée par
   `tests/Unit/Architecture/IsSuperAdminRecensementTest.php`.
4. `ResolveActiveProfile` : plus de branche super-admin, résolution commune.
5. Les tests qui affirmaient la vue globale sur une route d'agence sont réécrits (console ou cloisonnement).

## Critères d'acceptation

- [x] Sous un jeton de super-admin sans profil d'agence, `GET /api/properties`, `customers`, `leases`,
      `property-visits`, `bookings`, `invoices` ne rendent aucune fiche des agences A et B, chacune lisible par
      un admin de A (témoin) — `VuePlateformeDansLaConsoleSeuleTest`, rouge sur 5 tests sur 6 quand
      `agitEnConsole()` est ramené à `isSuperAdmin()` (ablation du 2026-12-16). Mesuré aussi sur la base de
      développement, en processus, sur les dix routes du relevé d'origine (2026-12-16) : le super-admin
      `super@takussan.sn` rend 0 partout (403 sur `properties/moderation` et `reviews`) contre
      572/4/344/344/1415/212/112/302/1293/1142 avant ; l'admin de l'agence 1, témoin, rend les mêmes totaux
      qu'avant (209/1/141/125/655/0/59/133/620/553).
- [x] Le même super-admin avec un profil d'admin actif de l'agence A rend exactement les identifiants que rend
      un autre admin de A sur ces six routes, et rien de B.
- [x] Sous ce jeton, `PATCH /api/properties/{id}` d'un bien de B rend 403 ; la décision de modération passe par
      `/api/admin/moderation/{id}/decide` (`ReviewModerationScopeTest`, `AvisAgenceContexteParLaRouteTest`).
- [x] `GET /api/admin/properties` (console) rend les biens de A et de B.
- [x] Un appel neuf de `isSuperAdmin()` hors des fichiers recensés fait rougir
      `IsSuperAdminRecensementTest` (ablation sur `BauxLisibles`).
- [x] Un super-admin titulaire d'un seul profil d'agence est lié à ce profil sans en-tête
      (`/api/auth/me` → `active_profile_id`), et sa liste suit ce profil.

- [x] Agir pour une agence passe par l'impersonation ouverte dans la console (ADR-0144 § 6, choix 4a) : sous le
      jeton de la session, le super-admin lit les biens, clients et baux de B et rien de A ; l'écriture rend 403
      `impersonation.read_only` (ADR-0055) — `VuePlateformeDansLaConsoleSeuleTest`.

## Décisions appliquées (recommandations validées par le porteur le 2026-12-16)

- Retirer un avis publié non signalé : la plateforme passe par le signalement, qui le met dans la file de la console
  (pas de retrait direct d'un avis publié).
- Les quatre autres gestes ci-dessous restent fermés ; une route `/api/admin` les rouvre si le besoin naît.

## Conséquences relevées pendant la livraison

Gestes que seul le super-admin atteignait par une route d'agence, que ni la console ni son front
n'empruntaient, et qui n'ont plus de chemin (ADR-0144 § 5 — à rouvrir par une route `/api/admin` si le
besoin naît) : créer une intégration de plateforme (`POST /api/integrations` sans agence), vérifier un
document (`POST /api/documents/{id}/verify`), lire les pièces sensibles d'un client sans agence
(`/api/customers/{id}/sensitive`), forcer le plafond de loyer d'un bail sans agence, retirer un avis publié
non signalé (la console traite les avis en attente ou signalés). Branches de code devenues inatteignables :
`SettingController` (portée `global`), `UserRoleController`, `UserAdminController`, `KpiConfigController`,
`ContactLeadResponseStatsController`, `DashboardRoleResolver:49`, `DocumentSearchService` (branche console).
