---
id: TCK-3620
title: "Un terme de bail que la demande tait est repris du bien et de l'agence"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3618]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-304--réglages-dagence-que-seul-lécran-applique-à-la-création"
tags: [api, lease, pistes]
---

## Objectif utilisateur

Un bail créé sans dire sa pénalité, ses charges ou sa caution naît avec celles que l'agence et l'annonce prévoient, au lieu de n'en avoir aucune.

## Contexte

Réf : **P304.02** du fichier de pistes. `POST /api/leases` avec le seul locataire et les dates répondait 201 et laissait tous les termes vides, alors que l'agence règle 5 % de pénalité. Seul le formulaire complet préremplissait ; un second écran passait à côté (P304.01).

## Décision du porteur

> à la création et à l'aperçu, chaque clé absente de la demande est remplie par `LeaseDefaults` ; une valeur envoyée gagne, `0` et `null` compris ; les termes de la candidature gardent leur priorité ; les baux existants ne changent pas ; test : terme par terme, `GET /api/leases/defaults` est égal au bail créé sans ces clés

## Hypothèses (mode sans humain)

- Une vente ne reprend que son prix et le jour de paiement : le formulaire lui retire déjà tous les termes de location.
- « Les termes de la candidature gardent leur priorité » s'entend avec ADR-0110 § 10, « jamais du bien » : une caution que la candidature ne dit pas reste vide, son loyer aussi. Le prix d'une offre d'achat suit la même règle.
- La caution reprise vaut les mois du bien × le loyer **du bail** : quand la demande tait aussi le loyer, c'est exactement la valeur de `GET /api/leases/defaults` ; quand elle en envoie un autre, c'est la règle du formulaire (TCK-2643).

## Delta à produire

- [x] `LeaseDefaults::remplir()`, appelée par `LeaseService::prepare()` (création et aperçu).
- [x] Les termes proposés et les termes repris sortent d'une même méthode.
- [x] Tests dans `LeaseDefaultsTest` ; `StoreLeaseWithLateFeeTest` et `LeaseFromBookingTest` suivent la règle.

## Critères d'acceptation

- [x] AC1 — Terme par terme, la lecture proposée est égale au bail créé sans ces clés.
- [x] AC2 — `0` et `null` envoyés gagnent.
- [x] AC3 — Le loyer et la caution d'une candidature l'emportent ; charges et pénalité viennent du bien et de l'agence.
- [x] AC4 — L'aperçu imprime les mêmes termes.

## Hors périmètre

- Le renouvellement, qui recopie son parent : un bail ancien aux termes vides les garde.
- `docs/features.md` §1.4 : la reprise d'un terme tu par l'API est à y reporter (`/sync-specs`).

## Notes d'implémentation

- Le plafond de révision, que le formulaire n'envoie pas, s'écrit désormais sur chaque location neuve : il est figé dès la création au réglage du jour, et non plus à la signature.
- Le formulaire ne peut pas perdre une valeur vidée : un champ vidé y vaut `null`, que le schéma refuse, jamais une clé absente.
- `test_sans_eux_le_bail_nait_comme_avant` est retiré : il figeait la règle renversée, et le test terme par terme le remplace.
- Ablations, toutes rouges : l'appel à `remplir()` (5 tests), l'exclusion des termes de la candidature, `array_key_exists` en `isset`, la liste propre à la vente.
