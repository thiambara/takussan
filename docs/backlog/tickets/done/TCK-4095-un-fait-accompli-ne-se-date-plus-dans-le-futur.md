---
id: TCK-4095
title: "Un fait accompli ne se date plus dans le futur"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-395--dates-dun-fait-accompli-reçues-sans-borne"
tags: [api, front, finances, etat-des-lieux, pistes]
---

## Objectif utilisateur

Un virement fait, une période close, un état des lieux ou une facture émise portent une date qui a eu lieu.

## Contexte

Réf : **P395.01**, **P395.02**, **P395.03**, **P395.04** du fichier de pistes. Quatre dates de faits accomplis n'avaient pas de borne haute, ni dans l'API ni dans leur sélecteur.

## Décision du porteur (déléguée)

> Un état des lieux accepte toute heure du jour même : l'agent peut le préparer le matin pour l'après-midi.
>
> Aucune borne basse : l'agence peut enregistrer un fait ancien.

## Contraintes strictes (métier)

- Même règle que l'encaissement (ADR-0158, point 7) : pas de borne basse.

## Delta à produire

- [x] `processed_at` : maintenant au plus tard ; `period_end` et `issue_date` : aujourd'hui au plus tard ; `conducted_at` : le jour même au plus tard.
- [x] Message commun `validation.rules.fait_futur`.
- [x] Les quatre sélecteurs s'arrêtent à aujourd'hui.

## Critères d'acceptation

- [x] AC1 — Virement daté du lendemain → 422, du jour → 200.
- [x] AC2 — Période finissant plus tard → 422 à l'aperçu et à la clôture.
- [x] AC3 — État des lieux du lendemain → 422, de l'après-midi même → 201.
- [x] AC4 — Facture datée du lendemain → 422, l'échéance reste libre.

## Hors périmètre

- L'encaissement, déjà borné par TCK-4015.
