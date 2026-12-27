---
id: TCK-3729
title: "Seul un profil actif impose le second facteur"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  adr:
    - "docs/adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-317--droits-rendus-par-lapi-face-aux-refus-posés-avant-la-policy"
tags: [back, auth, two-factor, pistes]
---

## Objectif utilisateur

Une personne suspendue dans une agence, ou retirée de la plateforme, n'est plus tenue au second facteur là où elle travaille encore.

## Contexte

Réf : **P317.03** du fichier de pistes. L'obligation lisait l'existence d'un profil d'administrateur ou d'opérateur, pas son statut : même cause que P313.01. La règle est écrite à l'ADR-0033, amendement du 2026-12-25 (« à qui et où le second facteur s'impose »), point 2.

## Décision du porteur

> l'obligation de second facteur ne compte que les profils actifs ; elle revient à la réactivation ; tests : admin suspendu, opérateur retiré → plus d'obligation ; réactivé → obligation ; spec : ADR-0033 § 8, amendée par la session

## Delta à produire

- [x] `TwoFactorRequirement` ne compte que les profils d'administrateur et de plateforme actifs.
- [x] `RequireTwoFactor` et `RequireRecentTwoFactor` de même pour la plateforme.
- [x] `HasProfiles::holdsPlatformProfile()`, sans appelant, est retiré.
- [x] Tests dans `AgencyStaffTwoFactorTest`.

## Critères d'acceptation

- [x] AC1 — Agent d'une agence qui n'exige rien, avec un profil d'administrateur suspendu, d'administrateur archivé ou d'opérateur retiré : une action protégée ne rend plus `two_factor_required`, `/auth/me` rend `two_factor_mandatory: false`, et le second facteur se désactive.
- [x] AC2 — Le profil redevenu actif, l'obligation revient sur les trois.

## Hors périmètre

- L'agent, déjà jugé sur un profil actif (TCK-587).

## Notes d'implémentation

- `RequireRecentTwoFactor` n'était pas cité par la piste ; il lisait la même méthode, pour la preuve récente demandée à la plateforme.
- Ablations : profils d'administrateur non filtrés, 2 rouges ; profil de plateforme non filtré, 1 rouge dans chacun des trois fichiers.
