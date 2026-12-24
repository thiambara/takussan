---
id: TCK-3464
title: "Un contact sur place se dit non vérifié, sur l'annonce comme dans les guides"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-633, TCK-3029]
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-280--guides-publics--ce-quils-disent-de-takussan-face-au-code"
tags: [front, guides, contact, pistes]
---

## Objectif utilisateur

Le visiteur qui appelle le gardien d'un bien sait que Takussan n'a pas vérifié ce numéro.

## Contexte

Réf : **P280.02** du fichier de pistes. Le guide « Vérifier une agence » disait tout numéro vérifié par SMS, alors qu'un contact sur place est servi sans vérification (TCK-633) et sans que la liste le dise. Critère accordé : V7.

## Décision du porteur

> (1) `verifier-une-agence` : « le numéro de l'annonceur n'est affiché que s'il a été vérifié par un code ; celui d'un contact sur place (gardien, voisin) ne passe pas par cette vérification », et son équivalent `en` ; `arnaques-immobilieres` : retirer « que l'annonceur saisit lui-même » ; dans les deux langues du guide, sans signature neuve (P280.03) ; (2) `ListeDeNumeros`, sur `kind: on_site` seulement : « · numéro non vérifié » après le libellé (`en` : « · number not verified », texte français en `wo`) ; le numéro reste servi et composable ; test : composant, contact `on_site` et numéro de l'annonceur

## Hypothèses (mode sans humain)

- `arnaques-immobilieres` garde « un code reçu par SMS » : la décision n'y retire que « que l'annonceur saisit lui-même ».

## Delta à produire

- [x] `ListeDeNumeros` : la mention, sur `kind: on_site` seulement ; clé `property.contacts.public.unverified` (texte français en `wo`, pause du wolof).
- [x] `verifier-une-agence` et `arnaques-immobilieres`, en `fr` et en `en`.
- [x] Tests : `ListeDeNumeros.test.tsx`, quatre lignes de `garde-des-guides.test.ts`.

## Critères d'acceptation

- [x] AC1 — Un contact sur place, avec ou sans libellé, porte la mention et reste composable.
- [x] AC2 — Le numéro principal et le second ne la portent pas.
- [x] AC3 — Les deux guides disent l'exception, sans l'attribuer à l'annonceur.

## Hors périmètre

- L'API : elle sert toujours ces numéros, et `kind` suffisait.

## Notes d'implémentation

- Rouge avant correctif : 2 cas du composant, 4 des guides. Ablation de la condition (mention sur toute ligne) : 2 rouges.
- La mention est hors du libellé tronqué : un libellé long s'abrège, elle non.
