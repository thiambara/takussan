---
id: TCK-3656
title: "Un bien s'enregistre quand son quartier est la proposition d'un collègue ou a été fusionné entre-temps"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#4-address"
    - "docs/models-spec.md#91-geoneighborhood-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-312--nom-de-lieu-saisi-ou-collecté-rattaché-après-un-renommage-ou-une-fusion"
tags: [full, geo, referentiel, biens, formulaire, pistes]
---

## Objectif utilisateur

L'administrateur qui corrige le prix d'un bien, ou l'annonceur qui reprend un brouillon, enregistre sans que l'API refuse le quartier qu'elle a elle-même rendu.

## Contexte

Réf : **P312.02** et **P312.03** du fichier de pistes. `GeoAddressRules` jugeait l'identifiant sans regarder l'adresse modifiée ni la fusion : 422 sur `address.geo_neighborhood_id`, et rien d'enregistré. ADR-0062 § 5 : la proposition sert aussitôt son adresse ; `GeoAddressCanonicalizer`, règle 3 : la fusion est suivie.

## Contraintes strictes (métier)

- La proposition d'un tiers reste refusée à la création, et sur un bien qui ne la porte pas.
- Un quartier fusionné se juge par sa cible, dans la ville fournie.
- Un quartier refusé reste refusé par identifiant.
- Le formulaire n'oublie un identifiant qu'une fois la liste lue, jamais sur une panne, et sans marquer le champ comme modifié.

## Delta à produire

- [x] `GeoAddressRules::designable()` : approuvé, proposition de l'appelant, ou proposition que l'adresse porte déjà ; un fusionné par sa cible.
- [x] `UpdatePropertyRequest` donne l'adresse du bien.
- [x] `ChampsLieu` : un identifiant absent de la liste lue s'oublie, et le texte est rapproché de nouveau ; `useReferentielGeo` rend `quartiersCharges`.

## Critères d'acceptation

- [x] AC1 — Prix changé par un administrateur, adresse relue renvoyée, quartier proposé par un agent : 200, rattachement gardé.
- [x] AC2 — La même proposition sur un autre bien, ou à la création : 422.
- [x] AC3 — « Point E » fusionné dans « Fann » avant l'envoi : 201 et 200, adresse sur « Fann ».
- [x] AC4 — Formulaire : identifiant absent de la liste lue → oublié ou remplacé par celui que le texte nomme, champ non modifié ; liste non lue → gardé.

## Hors périmètre

- Le bandeau d'erreur qui nomme `address.geo neighborhood id` en clair : le refus restant est celui d'un identifiant que l'écran n'envoie plus.

## Notes d'implémentation

- Depuis TCK-3633, l'écran d'édition n'envoie que les champs modifiés : un prix changé seul ne passait déjà plus par ce refus. Il restait pour l'API, pour un quartier réenvoyé et pour un brouillon.
- Oublier l'identifiant de la proposition d'un collègue ne la détache pas : non modifié, il ne part pas ; et un texte envoyé seul retombe sur elle (`trouver()` ne regarde pas l'auteur).
- Ablations : proposition déjà portée → 2 rouges ; cible de fusion → 2 rouges ; oubli côté front → 2 rouges ; attente de la liste → 1 rouge.
