---
id: TCK-3585
title: "La fin de l'assistant d'entrée ne relève pas un profil suspendu, bloqué ou parti"
status: done
phase: P1
family: back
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
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-305--linvité-qui-accepte-puis-quitte-son-assistant-dentrée-avant-la-fin"
tags: [api, onboarding, security, pistes]
---

## Objectif utilisateur

Une agence qui suspend un membre, bloque un bailleur ou enregistre un départ garde la main : l'intéressé ne rouvre pas lui-même son accès.

## Contexte

Réf : **P305.01** du fichier de pistes. `complete()` des trois assistants repassait à `active` tout profil qui ne l'était pas. La règle est déjà écrite : TCK-592 pour le prestataire suspendu, TCK-2192 pour l'acceptation, ADR-0108 § 5 pour le départ.

## Hypothèses (mode sans humain)

- Le refus reprend le code de l'acceptation, `invitation.profile_unavailable` (409), sans texte neuf. Le prestataire suspendu garde son 403 `onboarding.service_provider_suspended`.

## Delta à produire

- [x] `AgentOnboardingService`, `OwnerOnboardingService`, `ServiceProviderOnboardingService` : seuls `draft` et `active` finissent l'assistant ; jugé avant la vérification du code.
- [x] Tests dans `AgentOnboardingTest`, `OwnerOnboardingTest`, `ServiceProviderOnboardingTest`.

## Critères d'acceptation

- [x] Agent suspendu ou inactif, bailleur bloqué ou parti, prestataire inactif : 409, statut inchangé, aucun cookie, aucun journal, numéro non marqué vérifié.
- [x] Prestataire suspendu : 403 inchangé.
- [x] Profil `draft` ou `active` : comme avant.

## Hors périmètre

- Réactiver un membre : le geste reste celui de l'agence.

## Notes d'implémentation

- Ablation : sans les trois refus, les 5 cas rendent 200 au lieu de 409 (relevé avant correctif) ; avec, verts.
- Le refus précède la vérification du code : placé après, un code juste était consommé.
