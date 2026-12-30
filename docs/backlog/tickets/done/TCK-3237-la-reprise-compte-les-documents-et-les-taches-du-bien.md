---
id: TCK-3237
title: "La reprise d'un bien qui porte un document ou une tâche passe par le support"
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
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0079-la-publication-sous-mandat-takussan.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [radar, mandat, donnees-personnelles, back, pistes]
---

## Objectif utilisateur

L'équipe Takussan ne perd ni ses tâches ni ses documents internes quand un annonceur reprend son bien, et l'annonceur ne les reçoit pas par erreur.

## Contexte

Réf : **P265.07** du fichier de pistes. Règle : ADR-0079, amendement du 2026-12-23, § 3.

**Décision du porteur** : « un bien qui porte un document ou une tâche renvoie la reprise au support, comme le reste de la gestion (409 `radar.claim.mandate_support_required`, avant l'envoi du code) ; rien n'est transmis ni perdu ; garde : un test énumère les tables liées à un bien, colonnes polymorphes comprises, et exige que chacune soit classée ; tests : document seul, tâche seule → 409, bien sans gestion → reprise ; spec : ADR-0079, amendée par la session »

## Contrat de données

- `GET /api/radar/claims/{jeton}` : `account.state = mandate_support` ; envoi du code et confirmation : 409 `radar.claim.mandate_support_required`.

## Contraintes strictes (métier)

- Rejugé sous le verrou, comme le reste de la gestion.

## Delta à produire

- [x] Documents et tâches dans `RadarMandateTakeBack::transferable()`.
- [x] Garde : toute table liée à un bien est classée.

## Critères d'acceptation

- [x] AC1 — Un document seul, une tâche seule → 409 avant tout SMS, et les biens restent sous mandat.
- [x] AC2 — Un bien sans gestion se reprend.
- [x] AC3 — Une table neuve liée à un bien, par clé, par nom de colonne ou par lien polymorphe, rougit tant qu'elle n'est pas classée.

## Hors périmètre

- Le déplacement des documents et des tâches par le support : une décision humaine.

## Notes d'implémentation

- La garde lit le schéma de la base de test : clés étrangères vers `properties`, colonnes en `property_id(s)`, et tout couple
  `x_type` / `x_id`. Ce qui renvoie au support se lit dans les constantes du service, pas dans une seconde liste.
- Un document ou une tâche supprimés (corbeille) comptent aussi, comme les autres tables de gestion, lues sans filtre.
- Ablation : `documents` retiré de `MANAGEMENT_MORPHS`, le cas « un document » et la garde rougissent.
