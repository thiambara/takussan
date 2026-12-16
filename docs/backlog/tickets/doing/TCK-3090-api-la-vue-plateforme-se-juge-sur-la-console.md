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

- [ ] Sous un jeton de super-admin sans profil d'agence, `GET /api/properties`, `customers`, `leases`,
      `property-visits`, `tasks`, `reviews`, `bookings`, `invoices`, `payouts`, `properties/moderation`
      ne rendent **aucune** ligne d'une agence (test de recensement par route, qui rougit si une seule en rend).
- [ ] Le même super-admin avec un profil d'admin actif de l'agence A rend exactement ce que rend un autre
      admin de A (égalité des identifiants, pas des comptes), et rien de l'agence B.
- [ ] Sous ce jeton, une écriture sur un bien de l'agence B par une route d'agence (`PATCH /api/properties/{id}`)
      rend 403 ; la même décision par `/api/admin/moderation/{id}/decide` aboutit.
- [ ] `GET /api/admin/properties` (console) rend toujours les biens de toutes les agences.
- [ ] Un appel neuf de `isSuperAdmin()` hors des fichiers recensés fait rougir le test de recensement
      (prouvé par ablation).
- [ ] Un super-admin titulaire d'un seul profil d'agence est résolu sur ce profil sans en-tête (bascule
      automatique commune).
