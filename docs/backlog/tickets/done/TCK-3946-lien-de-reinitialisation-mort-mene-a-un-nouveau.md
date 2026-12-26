---
id: TCK-3946
title: "Un lien de réinitialisation mort mène à la demande d'un nouveau lien"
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
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-340--étapes-dun-parcours-dont-la-preuve-davant-ne-vaut-plus"
tags: [front, auth, password, pistes]
---

## Objectif utilisateur

Une personne dont le lien de réinitialisation est mort en demande un autre d'un clic.

## Contexte

Réf : **P340.05** du fichier de pistes. La page disait « Demandez-en un nouveau » sous un formulaire qui ne pouvait plus aboutir, sans y mener.

## Décision du porteur (déléguée)

validé (délégué) — lien de réinitialisation ordinaire (sans `activation=1`) : sur `password_reset.invalid_link`, la page remplace le formulaire par l'écran « Lien invalide » déjà écrit pour une URL incomplète, avec son lien « Demander un nouveau lien » vers `/auth/forgot-password` ; rien n'est vérifié à l'ouverture, les autres refus gardent le formulaire, aucun texte neuf, l'API ne change pas ; avec `activation=1`, l'écran ne change pas ; tests : ce code sans `activation` → plus de formulaire et le lien présent ; un autre refus → le formulaire reste ; ce code avec `activation=1` → l'écran d'aujourd'hui ; reste : ce que dit un lien d'activation expiré ou déjà utilisé, et l'adresse préremplie sur « Mot de passe oublié »

## Reste à faire

ce que dit un lien d'activation expiré ou déjà utilisé, et l'adresse préremplie sur « Mot de passe oublié »

## Contraintes strictes (métier)

- L'API ne change pas, et rien n'est vérifié à l'ouverture : elle ne dit pas si un compte existe.
- Aucun texte neuf.

## Delta à produire

- [x] La page de réinitialisation, sur ce refus et sans `activation=1`.
- [x] Trois cas dans `transactional-links.test.tsx`.

## Critères d'acceptation

- [x] AC1 — `password_reset.invalid_link` sans `activation` : plus de formulaire, le lien vers `/auth/forgot-password` est présent.
- [x] AC2 — un autre refus garde le formulaire.
- [x] AC3 — le même code avec `activation=1` garde l'écran d'aujourd'hui.

## Hors périmètre

- Le « Reste à faire » ci-dessus.

## Notes d'implémentation

- Le texte de l'écran porte `role="alert"` quand il remplace le formulaire : le refus restait annoncé, il doit le rester.
- Ablation : page d'avant → AC1 rouge ; AC2 et AC3 sont des témoins, verts dans les deux cas.
