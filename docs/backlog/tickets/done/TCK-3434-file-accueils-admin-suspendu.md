---
id: TCK-3434
title: "Accueils de locataires en attente : la file au seul personnel de l'espace ouvert"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#50-tenantonboardingchecklist-"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-290--règles-daccès-écrites-hors-des-policies-face-à-la-fiche-du-même-objet"
tags: [back, baux, autorisation, pistes, adr-0031]
---

## Objectif utilisateur

Les coordonnées des locataires d'une agence ne sortent que vers son personnel en poste.

## Contexte

Réf : **P290.06** du fichier de pistes. `TenantOnboardingPendingController` lisait `agencyAdminProfiles()` sans `active()`, et aucune de ses deux branches ne regardait l'espace ouvert : un administrateur suspendu, ou un membre de deux agences sous l'autre espace, recevait la file (200) quand la fiche du bail lui rendait 403. Avec `include=user,lease`, elle porte le nom, l'e-mail et le téléphone du locataire.

## Contraintes strictes (métier)

- ADR-0031 § 1 : toute clause de périmètre d'agence lit `staffAgencyId()` ; § 3 : un profil suspendu ne confère rien.
- Le bailleur reste dehors (TCK-378).

## Delta à produire

- [x] `TenantOnboardingPendingController::index` compare `staffAgencyId()` à l'agence de la route.
- [x] Tests dans `TenantOnboardingChecklistTest`.

## Critères d'acceptation

- [x] AC1 — Administrateur suspendu : 403.
- [x] AC2 — Administrateur ou agent de A sous l'espace B : 403 ; sous l'espace A : 200.
- [x] AC3 — Bailleur : 403, inchangé.

## Hors périmètre

- Les autres règles d'accès de l'angle 290, soumises au porteur.

## Notes d'implémentation

- Ablation : l'ancien test de profil remis, 3 rouges ; `isStaffAt()` sans l'espace ouvert, 2 rouges ; `agency_id` à la place de `staffAgencyId()`, le cas du bailleur rougit.
- `test_pending_endpoint_admits_agency_admin_with_multi_profile` est remplacé : il exigeait la file pour un compte de deux agences sans aucun espace ouvert. Son équivalent ouvre l'espace de l'agence ; sans espace résolu, la réponse est désormais 403, comme sur la fiche du bail.
