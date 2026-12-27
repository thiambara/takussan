---
id: TCK-3677
title: "« Désactiver » la double authentification n'est plus offert à qui elle est imposée"
status: done
phase: P1
family: applicatif
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  adr:
    - "docs/adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-317--droits-rendus-par-lapi-face-aux-refus-posés-avant-la-policy"
tags: [back, front, securite, profil, pistes]
---

## Objectif utilisateur

La personne à qui le second facteur est imposé le lit dans ses réglages, au lieu de l'apprendre par un refus après avoir tapé son mot de passe.

## Contexte

Réf : **P317.05** du fichier de pistes. Le bouton ne dépend que de `two_factor_enabled` ; l'API refuse ensuite par 422 `two_factor_mandatory`, et rien dans le compte rendu ne l'annonce.

**Décision du porteur (déléguée)** : validé (délégué) — l'API rend, pour soi seul, si le second facteur est imposé au compte, par le même `TwoFactorRequirement::isMandatory()` que le refus ; quand il l'est, la section montre à la place de « Désactiver » le texte que l'API rend déjà (`auth.two_factor.mandatory` : « La double authentification est obligatoire pour votre compte : elle se renouvelle, elle ne se désactive pas. »), porté par les messages du front ; « Remplacer l'appareil » et « Régénérer » restent ; sans cette information, le bouton reste ; ni la règle ni le refus de l'API ne changent

## Contrat de données

- `UserResource`, bloc « pour soi » : `two_factor_mandatory` (booléen). Absent pour un autre membre.
- Le compte de la session (`GET /api/auth/me`) le porte jusqu'à la section « Sécurité » du profil.

## Direction UX / Artistique

Une phrase sobre à la place du bouton, sous les deux gestes qui restent. Ni alerte ni couleur.

## Contraintes strictes (métier)

- Une seule règle : `TwoFactorRequirement::isMandatory()`, celle du refus.
- L'information d'un collègue ne sort pas dans la liste des membres d'une agence.

## Delta à produire

- [x] `UserResource` : `two_factor_mandatory`, pour soi seul.
- [x] Section « double authentification » du profil : le texte remplace « Désactiver » quand elle est imposée.
- [x] Clé de message en `fr` et `en` ; `wo` porte le texte français (wolof en pause).
- [x] Tests : `TwoFactorDisableTest` (API), `TwoFactorSection.test.tsx` et `ProfileSecuritySection.second-facteur.tck-2160.test.tsx` (front).

## Critères d'acceptation

- [x] AC1 — `GET /api/auth/me` rend `true` pour un super-admin, un admin d'agence et l'agent d'une agence qui l'impose, `false` pour un agent libre et un client.
- [x] AC2 — La liste des membres d'une agence ne rend pas la clé pour un collègue.
- [x] AC3 — Second facteur imposé : pas de « Désactiver », la phrase se lit, « Remplacer l'appareil » et « Régénérer » restent.
- [x] AC4 — Non imposé, ou information absente : « Désactiver » reste.

## Hors périmètre

- Qui est concerné par l'obligation (P317.03, au porteur) : l'écran suit la règle.

## Notes d'implémentation

- `GET /api/auth/me` rend le compte sans enveloppe `data` : une assertion sur `data.…` y est rouge avec ou sans le code. Le rouge des cinq cas d'obligation a donc été établi par ablation, une fois le chemin corrigé.
- Ablations : la clé retirée → 6 tests rouges ; la clé sortie du bloc « pour soi » → `la liste des membres ne dit pas l obligation d un collegue` rouge ; l'obligation non passée à la section → le cas « imposée » rouge.
