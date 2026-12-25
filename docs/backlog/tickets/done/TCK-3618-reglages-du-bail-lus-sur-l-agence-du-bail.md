---
id: TCK-3618
title: "Les réglages proposés pour un bail sont ceux de l'agence qui le recevra"
status: done
phase: P1
family: back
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
tags: [api, lease, pistes]
---

## Objectif utilisateur

Un bailleur rattaché à une agence, qui ouvre un bail sur un bien à lui sans agence, se voit proposer la pénalité et l'indemnité de l'agence où son bail entrera.

## Contexte

Réf : **P304.05** du fichier de pistes. Le bail d'un bien sans agence prend l'agence de l'appelant (`LeaseService::agenceDuBail()`), mais `LeaseDefaults` lisait la pénalité, le délai, l'indemnité et la révision sur la seule agence du bien : 0 % et 2 mois, « plateforme », pour un bail créé dans une agence à 5 % et 4 mois.

## Décision du porteur

> `LeaseDefaults` lit tous ses réglages sur `LeaseService::agenceDuBail()`, comme la devise ; les baux existants ne changent pas ; test : bien sans agence → les réglages lus sont ceux de l'agence du bail créé

## Hypothèses (mode sans humain)

- `agency_commission_rate` n'est pas un réglage repris par le bail mais une information au personnel : elle reste jugée sur l'agence du **bien**, comme la création, qui refuse (403 `lease.commission_forbidden`) une commission sur un bien sans agence. L'annoncer là mènerait à un refus.

## Delta à produire

- [x] `LeaseDefaults::for()` lit ses réglages, et `can_edit_agency_settings`, sur l'agence du bail.
- [x] Test dans `LeaseDefaultsTest`.

## Critères d'acceptation

- [x] AC1 — Bien sans agence : pénalité, délai, indemnité et plafond sont ceux de l'agence du bail créé, source `agency`.
- [x] AC2 — Aucun bail existant ne change (rien n'est écrit).

## Hors périmètre

- Le rattachement d'un bail dont le bien n'a pas d'agence.

## Notes d'implémentation

- Le test a rougi avant le correctif (`0`, `platform` au lieu de `5`, `agency`) : c'est aussi l'ablation, le correctif tenant en une ligne.
