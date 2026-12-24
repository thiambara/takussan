---
id: TCK-3324
title: "La fiche publique d'un propriétaire ne rend plus son numéro"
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
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-278--ce-que-les-écrans-promettent-dun-numéro-de-téléphone"
tags: [back, contact, rgpd, pistes]
---

## Objectif utilisateur

Un particulier qui publie une annonce ne voit pas son numéro servi à qui lit sa fiche publique par l'API.

## Contexte

Réf : **P278.02** du fichier de pistes. Critère accordé : V3. Suite de TCK-2523, appliqué au front seulement.

## Décision du porteur

> la fiche publique d'une personne ne rend `phone` et `phone_whatsapp` que pour `public_role = agent` ; pour un propriétaire, les deux sont absents ; `…/contact` de l'annonce ne change pas ; le cas « particulier » de `NumeroPublieVerifieTest` est retourné, sur cette décision ; tests : propriétaire vérifié → son numéro nulle part dans la réponse, agent vérifié → servi

## Contrat de données

`GET /api/public/agents/{slug}` : `phone` et `phone_whatsapp` absents quand `public_role` vaut `owner`.

## Contraintes strictes (métier)

- Le numéro d'un particulier ne sort que par `GET /api/public/properties/{slug}/contact`, au geste et sous limiteur.

## Delta à produire

- [x] `PublicAgentController::show()` conditionne les deux clés au rôle public.
- [x] Le type du front déclare `phone` facultatif.
- [x] `NumeroPublieVerifieTest` : cas « particulier » et « compte sans annonce » retournés.

## Critères d'acceptation

- [x] AC1 — Propriétaire vérifié → ni clé, ni numéro sous aucune écriture dans la réponse.
- [x] AC2 — Agent vérifié → `phone` et `phone_whatsapp` servis.
- [x] AC3 — `…/contact` de l'annonce du particulier rend toujours son numéro.

## Hors périmètre

- `phone_verified`, qui reste servi : il ne porte aucun numéro.

## Notes d'implémentation

- Le « compte sans annonce » inscrit à l'annuaire a aussi `public_role = owner` : il perd son numéro par la même règle.
- Ablations, chacune remise : condition retirée de `phone` → 2 rouges ; de `phone_whatsapp` → 2 rouges.
