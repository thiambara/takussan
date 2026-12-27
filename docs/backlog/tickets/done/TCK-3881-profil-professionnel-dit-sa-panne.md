---
id: TCK-3881
title: "« Profil professionnel » du prestataire dit son chargement et sa panne"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#37-serviceproviderprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-335--écrans-communs-de-app-ouverts-par-un-prestataire-sans-agence-dans-son-profil"
tags: [front, profil, prestataire, erreurs, pistes]
---

## Objectif utilisateur

Quand ses réglages ne se lisent pas, le prestataire le sait et peut réessayer.

## Contexte

Réf : **P335.07** du fichier de pistes. `ProfileServiceProviderSection` ne rendait rien au chargement, en panne et sans profil : une page blanche dans les trois cas. La règle est écrite dans `docs/design-guidelines.md` : squelette au chargement, erreur en ligne avec « Réessayer ».

## Delta à produire

- [x] `Skeleton` pendant les deux lectures (profils, réglages).
- [x] `EchecDeLecture` si l'une des deux manque.
- [x] Rien quand le compte n'a pas de profil de prestataire.
- [x] Tests des quatre états.

## Critères d'acceptation

- [x] AC1 — Réglages en 500 : le message et « Réessayer », qui relit et rend le formulaire.
- [x] AC2 — Profils en 500 : le message aussi.
- [x] AC3 — Une relecture en panne garde le formulaire et la saisie.
- [x] AC4 — Sans profil de prestataire : rien.

## Hors périmètre

- La section de l'agent sur la même page : en panne, `ProfileAgentSection` écrit « Non renseigné ». Signalé dans la PR.

## Notes d'implémentation

- Aucun texte neuf. AC3 tient par construction : le formulaire passe avant l'erreur dès qu'une réponse est là.
- Sans le correctif : 3 cas rouges sur 4.
