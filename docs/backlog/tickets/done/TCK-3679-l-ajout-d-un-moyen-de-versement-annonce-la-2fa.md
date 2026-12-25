---
id: TCK-3679
title: "L'ajout d'un moyen de versement annonce qu'il faudra activer la double authentification"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
    - "docs/features.md#21-authentification--comptes"
  models: []
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-317--droits-rendus-par-lapi-face-aux-refus-posés-avant-la-policy"
tags: [front, versements, securite, profil, pistes]
---

## Objectif utilisateur

Le bailleur ou le prestataire sait, avant de remplir le formulaire, que l'ajout d'un moyen de versement lui demandera d'activer la double authentification.

## Contexte

Réf : **P317.08** du fichier de pistes. Sans second facteur, l'ajout rend 403 `two_factor_required` : la boîte d'enrôlement s'ouvre une fois le formulaire rempli, et rien ne l'annonçait.

**Décision du porteur (déléguée)** : validé (délégué) — une phrase en tête du formulaire d'ajout d'un moyen de versement, pour le seul compte sans second facteur actif : « Pour protéger vos versements, nous vous demanderons d'activer la double authentification. » ; rien pour un compte qui l'a déjà, ni quand l'information manque ; le formulaire, l'enrôlement et la reprise de l'ajout ne changent pas

## Contrat de données

- `two_factor_enabled` du compte de la session, déjà servi. L'API ne change pas.

## Direction UX / Artistique

Une ligne d'information discrète, dans la carte du formulaire, au-dessus du premier champ.

## Contraintes strictes (métier)

- L'absence d'information ne vaut pas « sans second facteur » : rien ne s'affiche.
- L'enrôlement et la reprise de l'ajout restent ceux de la garde (TCK-589).

## Delta à produire

- [x] La phrase en tête du formulaire, pour le seul compte dont `two_factor_enabled` vaut `false`.
- [x] Clé de message en `fr` et `en` ; `wo` porte le texte français (wolof en pause).
- [x] Tests dans `PayoutMethodsSection.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Compte sans second facteur : la phrase se lit avant le premier champ du formulaire.
- [x] AC2 — Second facteur actif, ou information absente : rien.
- [x] AC3 — Formulaire replié : rien.

## Hors périmètre

- Les autres gestes de la section qui demandent un code (choisir par défaut, retirer, envoyer le RIB).

## Notes d'implémentation

- Ablations : la condition relâchée à `!== true` → « information absente » rouge ; à `!== undefined` → « second facteur actif » rouge. Sans la phrase, les deux tests qui l'attendent étaient rouges.
- Après un enrôlement par la boîte de la garde, `refreshUser()` relit le compte (lu, `GardeDoubleFacteur`) : la phrase disparaît d'elle-même.
