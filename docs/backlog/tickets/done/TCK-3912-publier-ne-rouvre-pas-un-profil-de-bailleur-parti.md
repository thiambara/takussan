---
id: TCK-3912
title: "« Publier » ne rouvre pas le profil d'un bailleur parti"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-334--écritures-dapi-qui-reposent-un-état-actif-sans-lire-celui-quelles-remplacent"
tags: [api, onboarding, owners, pistes]
---

## Objectif utilisateur

La création automatique d'un espace rend l'espace existant sans toucher au profil de bailleur qui s'y trouve.

## Contexte

Réf : **P334.06** du fichier de pistes. `autoOnboard()` passait à `active` tout profil de bailleur trouvé, un départ enregistré ou une suspension compris, et rendait 500 sur un profil supprimé (unicité `user_id`, `agency_id`). L'ADR-0108 § 9 l'interdit.

## Décision du porteur (déléguée)

> `POST /api/host/individual/auto-onboard`, quand l'espace existe déjà : un profil de bailleur présent dans cet espace n'est pas touché, quel que soit son statut (`inactive`, `blocked`, supprimé en douceur) ; la route rend 200, `created: false` et l'espace, jamais 500 ; un profil de bailleur absent se crée comme aujourd'hui, et un espace neuf naît avec ses deux profils ; les deux appels du Radar (`RadarClaims`, `AdvertiserProvisioner`) gardent leur comportement actuel, épinglé par leurs tests, et le profil d'administrateur garde sa règle ; aucun texte neuf ; tests : profil `inactive`, `blocked` puis supprimé → 200 et ligne inchangée ; profil absent → créé `active` ; reste : ce que fait le Radar quand le profil de bailleur du compte n'est pas actif

## Contraintes strictes (métier)

- Aucun texte neuf.
- Les deux appels du Radar gardent leur comportement.
- Le profil d'administrateur garde sa règle.

## Delta à produire

- [x] `autoOnboard($user, reactivateOwner: false)` : le profil présent, supprimé compris, est rendu tel quel ; absent, il se crée `active`.
- [x] `RadarClaims` et `AdvertiserProvisioner` passent `reactivateOwner: true`.

## Critères d'acceptation

- [x] AC1 — Profil `inactive`, `blocked` ou supprimé → 200, `created: false`, ligne inchangée.
- [x] AC2 — Profil absent → créé `active`.
- [x] AC3 — Le Radar rouvre toujours le profil, dans ses deux chemins.

## Hors périmètre

- Ce que fait le Radar d'un profil de bailleur parti : voir « Reste à faire ».

## Reste à faire

- ce que fait le Radar quand le profil de bailleur du compte n'est pas actif

## Notes d'implémentation

- Le défaut du paramètre est le comportement sûr : un appelant neuf ne rouvre rien.
- Ablation : défaut et appels inversés, 3 rouges (la route et les deux chemins du Radar).
