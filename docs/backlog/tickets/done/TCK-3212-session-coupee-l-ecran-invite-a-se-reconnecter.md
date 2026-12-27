---
id: TCK-3212
title: "La session coupée pendant que l'écran est ouvert se dit, et mène à la connexion puis à la même page"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-262--écran-resté-ouvert-quand-le-droit-tombe-ou-que-la-relecture-échoue"
  adr:
    - "docs/adr/0004-profil-actif-resolu-par-middleware.md"
tags: [front, auth, pistes]
---

## Objectif utilisateur

La personne dont la session a été coupée l'apprend au premier refus et se reconnecte d'un geste, au lieu de presser
« Réessayer » devant une panne qui n'en est pas une.

## Contexte

Réf : **P262.08** du fichier de pistes, `validé` (V2 et V7).

`natureDeLErreur` ne connaissait que 403 et 404 : un 401 était une panne. Rien ne réagissait au 401 d'une lecture ;
seul `refreshUser` ferme le compte, et personne ne l'appelait.

## Décision du porteur

validé — au premier 401 d'une lecture authentifiée, un seul point relit le compte ; session fermée → « Votre session a expiré » et un bouton pour se reconnecter, sans « Réessayer », avec retour à la même page ; test : 401 au retour sur l'onglet

## Contrat de données

Aucune lecture neuve : `GET /api/auth/me`, relue au premier 401 d'une lecture.

## Direction UX / Artistique

`EmptyState` nu, plein écran, un seul bouton. Un bloc dont la première lecture est refusée, le compte se lisant
encore, porte le même message et le même bouton dans son `ErrorState`.

## Contraintes strictes (métier)

- Le 401 d'une lecture ne ferme rien seul : c'est la relecture du compte qui le dit.
- Jamais « Réessayer » sur un 401.

## Delta à produire

- [x] La nature `session` dans `natureDeLErreur`, et `SessionExpiree` dans `ErreurDeLecture`, `QueryBoundary` et `DataState`.
- [x] Un abonnement unique dans `AuthProvider`, qui relit le compte ; `sessionFermee` dans le contexte.
- [x] `SessionOuverte`, monté par `/app` et par la console.
- [x] Textes `fr` et `en` ; en `wo`, le texte français, à traduire.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — 401 au retour sur l'onglet, compte fermé : « Votre session a expiré », sans « Réessayer » ; le bouton mène à
  la connexion avec la page et sa requête en retour.
- [x] AC2 — Deux lectures refusées ensemble : une seule relecture du compte.
- [x] AC3 — Un 401 dont le compte se lit encore, un compte injoignable, une panne : rien ne se ferme, ce qui était lu reste.
- [x] AC4 — Un visiteur ne relit rien ; « Se déconnecter » ne se dit pas expiré.

## Hypothèses

- Sous impersonation, rien ne se relit : `refreshUser` fermerait la session de l'opérateur. La page suivante en sort
  déjà par `/api/auth/session-expired`.
- Les pages publiques redeviennent celles d'un visiteur, sans écran plein.

## Hors périmètre

- Une lecture faite hors de React Query, et une écriture refusée en 401.
- Les fiches qui portent leur propre bloc d'erreur sans `natureDeLErreur` : l'écran plein les couvre quand la session
  est fermée.
- La saisie en cours est perdue avec l'écran remplacé, sauf où un brouillon existe déjà.

## Notes d'implémentation

- Avant correctif, sans la nature `session` : 6 rouges sur 9, « Réessayer » compris.
- Ablations, chacune rouge : la relecture (3), le verrou des relectures simultanées (3), la garde du visiteur (1), la
  remise à zéro à la déconnexion (1), la nature (6), l'écran (1), la requête dans le retour (1).
- `DemandePerdue` lisait « tout sauf une panne » comme une demande perdue : elle nomme désormais refus et introuvable.
