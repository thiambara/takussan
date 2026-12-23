---
id: TCK-3132
title: "Pages de lieu : fusion notifiée, auteur juste, langue du chapô et description par facette"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-256--référencement-et-pages-de-lieu"
tags: [api, front, i18n, seo, lieux, pistes, adr-0141]
---

## Objectif utilisateur

Une personne qui trouve une page de lieu dans un moteur y lit une description qui dit ce que la page liste ; un
moteur ou un lecteur d'écran reçoit la bonne langue, le bon auteur et la bonne adresse.

## Contexte

Réf : **P256.06** du fichier de pistes, quatre petites améliorations des pages de lieu.

## Décision du porteur (déléguée)

validé (délégué) — les quatre points : (1) une fusion de quartiers dont la source portait un texte publié notifie IndexNow du chemin de la source et de celui de la cible, après validation de la transaction ; (2) l'auteur du JSON-LD d'un lieu est une `Organization` quand la signature est l'une des deux signatures par défaut de la rédaction (`AdminPlaceTextController::SIGNATURE_PAR_DEFAUT`), une `Person` sinon ; (3) le chapô des pages de contrat et de type porte `lang` de son texte ; (4) la description de ces pages reprend leur titre et leur compte : « {titre} : {N} annonces en ligne. », en anglais « {title}: {N} listings online. », avec le singulier, et le texte français sous `wo` ; à zéro annonce, la description actuelle reste

## Contraintes strictes (métier)

- La notification part après la validation de la transaction, par `NotifierLaPageDuLieu`.
- Aucun wolof neuf : la clé `wo` porte le texte français.

## Delta à produire

- [x] `GeoNeighborhoodModeration::fusionner()` : notifie le chemin de la source et celui de la cible.
- [x] `SlugPublicDeLieu::chemin()` : le chemin public d'un lieu, partagé avec `AdminPlaceTextController`.
- [x] `signed_by_editorial_team` dans le texte public d'un lieu (`PlaceText::signeParLaRedaction()`) ; `jsonLdLieu` en
      fait une `Organization`.
- [x] Chapô des pages de contrat et de type : `lang` de son texte.
- [x] Clé `places.facetMetaDescription` dans les trois langues.
- [x] Tests dans `PlaceTextTest`, `PublicPlaceTest`, `metadonnees-du-lieu.test.ts`, `jsonld-lieu.test.ts` et `PageDuLieu.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Source au texte publié : deux chemins notifiés, même si la cible garde ses textes ; source en
      brouillon : aucun.
- [x] AC2 — « Rédaction Takussan » et « Takussan editorial team » : `Organization` ; tout autre nom : `Person`.
- [x] AC3 — Le chapô porte la langue du texte servi ; le lien traduit qui le suit ne la porte pas.
- [x] AC4 — « Locations à Mermoz, Dakar : 7 annonces en ligne. », avec le singulier ; à zéro annonce et sur la page
      du lieu, la description d'avant.

## Hors périmètre

- La description de la page du lieu elle-même.

## Notes d'implémentation

- Une fusion peut viser un quartier encore en attente, qui n'a pas de page. Son chemin n'est alors pas notifié : il
  n'existe pas, et son nom est une proposition d'un compte. La source, qui n'est plus servie, l'est.
- Le texte publié de la source se lit avant le déplacement des textes ; après, elle n'en a plus.
- C'est l'API qui reconnaît la signature de la rédaction : recopiée dans le front, la liste aurait eu deux sources
  (et `check:i18n` la refuse).
- Le singulier s'écrit `=1` et non `one` : le wolof n'a pas de catégorie `one`, et le texte français y serait
  resté au pluriel.
- Ablations de la fusion : garde de la cible en attente → 1 rouge ; « publié » retiré → 1 ; appel retiré → 2 ;
  lecture après le déplacement → 1. Auteur : `Person` forcé côté front → 1 ; signature anglaise ignorée par l'API → 1.
  Avant correctif : description 2 rouges, `lang` 3.
