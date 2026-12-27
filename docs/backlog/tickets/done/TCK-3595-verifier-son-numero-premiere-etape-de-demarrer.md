---
id: TCK-3595
title: "« Vérifier votre numéro », première étape de « Démarrer » pour le bailleur, l'agent et le prestataire"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#37-serviceproviderprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-305--linvité-qui-accepte-puis-quitte-son-assistant-dentrée-avant-la-fin"
tags: [onboarding, telephone, menu]
---

## Objectif utilisateur

Un invité entré par mot de passe, dont l'assistant s'est arrêté avant le numéro, retrouve la vérification dans « Démarrer » au lieu de rester sans numéro vérifié, donc sans SMS ni publication.

## Contexte

Réf : **P305.06** du fichier de pistes. L'acceptation active le profil avant la vérification du numéro, et « Démarrer » n'avait que le premier bien et les pièces.

## Décision du porteur

une étape `numero`, « Vérifier votre numéro », en tête de « Démarrer » pour l'agent, le bailleur et le prestataire, faite dès que `phone_verified_at` est posé, menant à la vérification qui existe dans la section Sécurité du profil ; elle rappelle et ne bloque pas l'espace : aucun droit ne change ; tests : profil actif sans numéro vérifié → l'étape est là, pour les trois rôles ; vérifié → elle part ; textes en fr et en, le wolof portant le texte français

## Hypothèses (mode sans humain)

- L'hôte et l'administrateur d'agence n'ont pas l'étape : la décision nomme trois rôles.
- Un compte sans numéro saisi arrive sur la même section Sécurité, qui dit déjà d'en ajouter un.

## Delta à produire

- [x] `GET /api/me/espace/demarrage` rend `numero` en tête pour les profils bailleur, agent et prestataire, `faite` quand `users.phone_verified_at` est posé.
- [x] Le menu et l'accueil du bailleur la libellent et mènent à `/app/profile/security`.

## Critères d'acceptation

- [x] Profil actif, numéro non vérifié : l'étape est la première, pour les trois rôles.
- [x] Numéro vérifié : elle est faite, et sort du groupe.
- [x] La page visée s'ouvre aux trois rôles.

## Hors périmètre

- Aucun droit ne change et rien n'est bloqué.
- `docs/features.md` liste les étapes du groupe sans celle-ci : à reporter par `/sync-specs`.

## Notes d'implémentation

- `DemarrerDuBailleur` ignore une étape qu'il ne sait pas dire : sans l'ajouter à sa liste, l'accueil aurait montré l'étape suivante et un compte différent de celui du menu.
- Rouge avant correctif : 7 cas PHP, 4 cas Vitest.
- Le wolof des trois libellés porte le texte français.
