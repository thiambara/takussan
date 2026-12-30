---
id: TCK-3218
title: "Indice des prix, méthode v2 : trois annonceurs par case, doublons confirmés comptés une fois, contrats changés écartés"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: [TCK-3228]
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models:
    - "docs/models-spec.md#138-marketindexsnapshot-"
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-266--indice-des-prix-demandés"
tags: [back, front, indice, pistes, adr-0141]
---

## Objectif utilisateur

Lire un prix médian qui décrit un marché, pas le tarif d'un seul annonceur, ni un prix de vente pris pour un loyer.

## Contexte

Réfs : **P266.02, P266.05** du fichier de pistes.

Dix annonces d'une seule agence publiaient une médiane, et une vente passée en location après la fin du mois entrait dans
les loyers à son prix de vente. Les deux corrections changent la méthode : elles partent ensemble, en version 2.

## Décision du porteur

**P266.02** :

> une case ne se publie qu'avec dix annonces **et** trois annonceurs distincts (l'agence, sinon l'auteur) ; deux biens dont la suspicion de doublon est confirmée comptent une fois ; la page de méthode le dit en `fr` et `en` ; c'est la version 2 de la méthode, à livrer avec P266.05, pour les mois figés ensuite seulement : aucun mois figé n'est recalculé ; tests : dix annonces d'un seul annonceur → non publiée, trois annonceurs → publiée (ADR-0141, amendement du 2026-12-23)

**P266.05** :

> un bien dont le contrat ou la période de loyer a changé à partir de l'instant de référence est écarté du mois, d'après le journal d'activité, sans migration ; la page de méthode le dit ; version 2 de la méthode, à livrer avec P266.02 ; si le journal ne suffit pas à dater le changement, l'entrée revient à `retenu · à valider` au lieu d'une migration ; tests : la vente passée en location, avant et après son retrait → absente des locations (ADR-0141, amendement du 2026-12-23)

## Contraintes strictes (métier)

- Aucun mois figé n'est recalculé, quelle que soit la version qui l'a figé.
- Aucune migration : le changement de contrat se date par le journal d'activité.

## Delta à produire

- [x] `IndiceDesPrix` : `METHOD_VERSION` à 2, `SEUIL_ANNONCEURS`, doublons confirmés, contrat ou période changés écartés, mois figé jugé toutes versions confondues.
- [x] `DuplicateSuspicion::DECISIONS_CONFIRMEES`.
- [x] Troisième ligne `#` du CSV : le seuil d'annonceurs.
- [x] Page de méthode : seuil, annonces retenues, ligne « v2 » ; légende de l'indice : une case vide peut l'être faute d'annonceurs.
- [x] Tests dans `IndiceDesPrixTest` et `surface-de-l-indice.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Dix annonces d'un seul annonceur, ou de deux → case écrite, non publiée ; de trois → publiée.
- [x] AC2 — Deux biens au doublon confirmé → une annonce ; soupçon ouvert ou écarté → deux.
- [x] AC3 — La vente passée en location après son retrait, ou en ligne après la fin du mois → absente ; passée en location avant son retrait → comptée à son loyer.
- [x] AC4 — Un mois figé en version 1 ne reçoit aucune ligne de la version 2.
- [x] AC5 — La page de méthode annonce la version du calcul.

## Hors périmètre

- `docs/models-spec.md` et `docs/features.md`, fermées à ce passage : elles disent encore dix annonces seulement.
- La version rendue par `meta` : TCK-3228.

## Notes d'implémentation

- Les annonceurs se comptent sur les valeurs retenues : celui d'une valeur aberrante n'est pas dans le chiffre publié.
- Le journal suffit : toutes les écritures du contrat et de la période passent par le modèle (les deux seuls `UPDATE` directs sur `properties` touchent la mise en avant). Ses lignes de bien sont gardées douze mois : figer à la main un mois plus ancien ne verrait plus ces changements.
- `hide` et `remove` ferment aussi les soupçons ouverts d'un bien retiré pour un autre motif : ce bien remis en ligne compterait comme doublon confirmé de l'autre. La table ne distingue pas les deux cas.
- Le verrou consultatif ne porte plus la version : deux versions du même mois se sérialisent.
- En `wo`, `method.points.listings.body` garde son ancien texte français : P266.04 demande de ne pas y toucher, et `/wo/price-index` redirige vers `/fr`.
- Sept ablations rougissent : seuil d'annonceurs, annonceurs retenus, doublons, décision du doublon, période, date du changement, version du mois figé.
