---
id: TCK-3539
title: "Un bien de nouveau disponible entre dans le récapitulatif des prospects"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, front, crm, prospects, biens, migration, pistes]
---

## Objectif utilisateur

L'agent apprend qu'un bien libéré correspond à l'un de ses prospects, comme il l'apprend d'un bien neuf.

## Contexte

Réf : **P299.04** du fichier de pistes, `validé`. Critères accordés : V4 (colonne additive) et V7 (quels retours s'annoncent). Le récapitulatif ne lisait que la création, la publication et le prix (TCK-591) : rien de cela ne bouge quand un bien est libéré.

## Décision du porteur (déléguée)

> une colonne nullable et additive sur `properties`, avec son `down()`, datée par le modèle quand le bien quitte « loué », « brouillon », « en travaux » ou « indisponible » pour un statut proposable, et à sa première approbation ; pas après une retouche réapprouvée ; quatrième repère de la fenêtre de 24 h du récapitulatif, sans rattrapage de l'existant ; le texte devient « récent(s), de nouveau disponible(s) ou dont le prix a changé » en fr et en (le wolof porte le texte français) ; les alertes du public et `published_at` ne changent pas ; tests : bien loué, brouillon, en travaux ou indisponible rendu disponible → un récapitulatif, un seul ; bien privé approuvé pour la première fois → un ; retouche réapprouvée → aucun ; alerte du public → inchangée

## Delta à produire

- [x] Migration `2026_12_24_353900` : `properties.offerable_since`, nullable, sans reprise, avec son `down()`.
- [x] `Property::booted()` la date ; une copie part sans elle.
- [x] `SendProspectMatchDigest` la lit comme quatrième repère de sa fenêtre.
- [x] Le texte de l'avis, API et front, en `fr` et `en` ; `wo` porte le texte français.
- [x] Tests : `SendProspectMatchDigestTest`.

## Critères d'acceptation

- [x] AC1 — Un bien loué, en brouillon, en travaux ou indisponible rendu disponible par `PUT /status` : un récapitulatif, un seul.
- [x] AC2 — Un bien privé approuvé pour la première fois : un récapitulatif, un seul.
- [x] AC3 — Une retouche réapprouvée, même après un refus et une nouvelle soumission : aucun.
- [x] AC4 — `published_at`, que lisent les alertes du public, ne bouge pas.

## Hors périmètre

- `docs/models-spec.md` § 3 ne décrit pas encore `offerable_since`, ni `docs/features.md` § 1.6 ce repère : à reporter par `/sync-specs`.
- Un bien vendu ou archivé remis en vente : la décision ne le nomme pas, il ne s'annonce pas.
- Les mêmes biens dans les alertes du public (P279.05) : inchangé.

## Notes d'implémentation

- `approved_at` ne dit pas si une approbation est la première : une retouche l'efface. C'est la colonne qui le dit : un bien déjà proposable entre en file avec une date (la sienne, sinon sa création), que l'approbation garde ; un bien libéré ou jamais proposé y entre sans date.
- Dans une agence qui modère, un bien loué rendu disponible passe par la file : il s'annonce à son approbation.
- Une retouche déjà en file au moment du déploiement n'a pas de date : son approbation l'annoncera une fois à l'agent.
- Ablation : sans la date au retour, 5 rouges ; sans celle de l'approbation, 2 ; sans la date gardée en file, 1 ; sans l'effacement d'une date ancienne à l'entrée en file, 1 ; sans la remise à nul d'une copie, 1.
