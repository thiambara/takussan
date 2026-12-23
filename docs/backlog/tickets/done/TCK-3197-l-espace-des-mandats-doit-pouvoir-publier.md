---
id: TCK-3197
title: "Radar : rien ne se publie sous mandat dans un espace où le bien ne serait pas en ligne"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  adr:
    - "docs/adr/0079-la-publication-sous-mandat-takussan.md"
    - "docs/adr/0125-l-espace-pro-de-l-orientation-est-une-agence-verifiee-ensuite.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [api, web, radar, pistes, adr-0079, adr-0125]
---

## Objectif utilisateur

Le lien que l'opérateur donne à l'annonceur sous mandat mène à une annonce en ligne, et quelqu'un reçoit les demandes.

## Contexte

Réf : **P265.03** du fichier de pistes.

L'espace des mandats n'était refusé que suspendu ou sans administrateur principal désigné. Inactif ou modéré, la publication
réussissait avec un lien qui rendait 404 ; jamais vérifié ou d'administrateur supprimé, elle échouait après un aperçu sans blocage.

## Décision du porteur

> `RadarMandate::space()` n'accepte qu'un espace `active`, qui n'attend pas sa première vérification (`Agency::awaitsFirstVerification()`) et dont l'administrateur principal existe et peut ouvrir une session (`User::canOpenSession()`) ; sinon l'aperçu bloque et `publish-mandate` refuse, avec le même code existant `radar.mandate.space_missing`, sans rien écrire ; son texte dans la console devient « Aucun espace des mandats n’est désigné, ou il n’est pas actif, pas encore vérifié ou sans administrateur principal en mesure de se connecter : rien ne se publie sous mandat. » (« No mandate space is set, or it is not active, not verified yet, or has no primary admin able to sign in: nothing is published under mandate. ») ; test : un cas par état, aperçu et publication ; un espace des mandats soumis à la modération (`moderation_required`) est refusé de même, par le même code, et le texte de la console le dit aussi (« … ou soumis à validation … »)

## Contraintes strictes (métier)

- Un seul point de jugement, `RadarMandate::space()`, lu par l'aperçu et par la publication.
- Aucun code d'erreur neuf.

## Delta à produire

- [x] `RadarMandate::space()` ; texte de `radar.mandate.space_missing` côté API et `mandateSpaceMissing` côté console
  (wolof : le texte français, à relire).
- [x] Tests dans `RadarMandateTest` et `RadarPublication.mandat.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Suspendu, inactif, jamais vérifié, soumis à validation, sans administrateur, administrateur supprimé ou bloqué :
  l'aperçu bloque et la publication rend 422 `radar.mandate.space_missing`, sans rien écrire.
- [x] AC2 — Un espace ouvert en libre-service puis vérifié publie, et le bien est en ligne.
- [x] AC3 — La console nomme chacun de ces états.

## Hors périmètre

- Refuser l'espace à la saisie du réglage : P265.09.
- Les biens déjà publiés dans un espace qui cesse ensuite de convenir.

## Notes d'implémentation

- Le texte de l'API suit celui de la console : il parlait encore du seul espace suspendu.
- Ablations, 1 rouge au moins chacune : statut, première vérification, modération, existence de l'administrateur, compte bloqué.
