---
id: TCK-3624
title: "La caution, le jour de paiement et la date de fin d'un brouillon se modifient"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-304--réglages-dagence-que-seul-lécran-applique-à-la-création"
tags: [api, web, lease, pistes]
---

## Objectif utilisateur

L'agent qui s'est trompé de caution, de jour de paiement ou de date de fin corrige le brouillon, au lieu de l'abandonner et de le recréer.

## Contexte

Réf : **P304.09** du fichier de pistes, suite de P304.03 (TCK-3578). Le `PATCH` d'un brouillon qui portait l'un de ces termes répondait 200 sans rien changer, et « Modifier les termes » ne les montrait pas. ADR-0110 § 10 promet que tout reste modifiable avant l'envoi en signature.

## Décision du porteur

> `payment_day`, `deposit_amount` et `end_date` s'écrivent par le `PATCH` et par « Modifier les termes » tant que le bail est un brouillon, sous les bornes de la création ; refus codé dès l'envoi en signature ; tests : chaque clé écrite et lue au contrat, bail envoyé → `lease.terms_locked`, date de fin avant le début → 422

## Hypothèses (mode sans humain)

- « Tant que le bail est un brouillon » vaut aussi pour une vente, qui a une caution, un jour et une fin : la feuille s'ouvre sur une vente, avec ces trois seuls champs.
- La date de fin peut se vider : la création admet un bail sans terme.
- Les autres termes gardent leur règle : le `PATCH` les accepte encore pendant la signature, en défigeant le contrat.

## Delta à produire

- [x] `UpdateLeaseRequest` admet les trois clés, aux bornes de la création.
- [x] `LeaseController::update()` les refuse hors brouillon, sous verrou (`Lease::DRAFT_ONLY_TERMS`).
- [x] « Modifier les termes » les montre ; `abilities.edit_terms` vaut aussi pour une vente.
- [x] Le message de `lease.terms_locked` dit « envoyé à la signature ou signé » (`fr`, `en`).

## Critères d'acceptation

- [x] AC1 — Chaque clé s'écrit sur un brouillon et se lit au contrat imprimé.
- [x] AC2 — Bail envoyé en signature : 422 `lease.terms_locked`, rien n'est écrit.
- [x] AC3 — Fin au jour du début ou avant : 422 sur `end_date`.
- [x] AC4 — La feuille n'envoie que les clés changées, et `null` pour une date vidée.

## Hors périmètre

- Le début du bail, le loyer et le prix : ni la décision ni la feuille ne les visent.
- Le texte wolof existant de `lease.terms_locked` (wolof en pause).
- `docs/features.md` §1.4 : les termes modifiables d'un brouillon sont à y reporter (`/sync-specs`).

## Notes d'implémentation

- La date de fin se vide en recliquant le jour choisi du calendrier : aucun bouton « effacer » n'existe dans le composant partagé, et rien ne l'annonce à l'écran.
- `LeaseAbilitiesTest` figeait « jamais sur une vente » ; l'assertion est renversée.
- Ablations, toutes rouges : la liste `DRAFT_ONLY_TERMS`, la borne du début dans l'API et dans le schéma, le minimum du calendrier, le tri des champs d'une vente.
