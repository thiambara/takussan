---
id: TCK-3241
title: "La page de réclamation dit que les visiteurs obtiennent le numéro par le bouton de contact"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#12-recherche--découverte-publique"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0077-le-radar.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [radar, reclamation, donnees-personnelles, i18n, front, pistes]
---

## Objectif utilisateur

L'annonceur confirme ses annonces en sachant que les visiteurs auront son numéro.

## Contexte

Réf : **P265.01** du fichier de pistes. La publication pose le numéro de l'annonceur en contact du bien, servi à tout visiteur par `GET /api/public/properties/{slug}/contact` ; la page de réclamation affirmait le contraire à deux endroits.

**Décision du porteur** : « les deux phrases (`phoneHint` et `avantageNumero`) disent ce que fait le code : le numéro ne s'écrit pas dans le texte de l'annonce, les visiteurs l'obtiennent par le bouton de contact ; en `fr` et `en`, et le texte français en `wo` ; la publication ne change pas ; test : aucun des deux libellés ne nie l'affichage du numéro »

## Direction UX / Artistique

Mêmes emplacements, même longueur : deux phrases de texte, rien d'autre ne bouge.

## Contraintes strictes (métier)

- Aucun texte ne laisse croire que le numéro est caché.
- Pas de wolof neuf : `wo` porte le français.

## Delta à produire

- [x] `radarClaim.phoneHint` et `lienPublic.reclamation.avantageNumero` dans les trois langues.

## Critères d'acceptation

- [x] AC1 — Les deux libellés, dans chaque langue, nomment le bouton de contact et ne nient pas l'affichage du numéro.

## Hors périmètre

- Masquer le numéro aux visiteurs : l'autre option, écartée par le porteur.

## Notes d'implémentation

- Le test juge les textes, pas la publication : si le numéro cesse un jour d'être servi, les deux phrases sont à revoir avec elle.
- `wo` porte le français, à traduire.
