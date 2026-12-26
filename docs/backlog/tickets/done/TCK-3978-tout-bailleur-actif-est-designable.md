---
id: TCK-3978
title: "Tout bailleur actif de l'agence est désignable, membre du personnel ou non"
status: done
phase: P1
family: back
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-997, TCK-999]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, biens, bailleur, pistes]
---

## Objectif utilisateur

L'agence désigne comme bailleur d'un bien n'importe quel bailleur que l'écran lui propose.

## Contexte

Réf : **P342.03** du fichier de pistes. La liste propose le collègue aussi bailleur, et l'API répond qu'il n'est « pas un bailleur actif ».
ADR-0036, amendement du 2026-12-26, point 5.

## Décision du porteur

> tout bailleur `active` de l'agence du bien est désignable, membre du personnel ou non, à la saisie comme au transfert : `TitulaireALaSaisie::bailleurActif()` ne lit plus que le profil de bailleur ; un bien ainsi désigné est à lui, jamais « gardé par l'agence » ; la séparation des tâches ne change pas : il ne prépare ni n'approuve son propre reversement ; amendement d'ADR-0036, qui remplace le refus de TCK-997 ; tests : chaque bailleur que la liste propose est accepté par la création et par le transfert ; profil `blocked`, `inactive` ou `draft` → refus comme aujourd'hui ; le cas AC2 de `PropertyOwnerDesignationTest` est réécrit sur cette décision

## Contrat de données

- `POST /api/properties` (`owner_id`) et `PUT /api/properties/{id}/owner`, existants, formes inchangées.

## Contraintes strictes (métier)

- Seul un profil de bailleur `active` dans l'agence du bien est désignable.
- Le bénéficiaire ne prépare ni n'approuve son reversement (ADR-0039 § 4), inchangé.

## Delta à produire

- [x] `TitulaireALaSaisie::bailleurActif()` ne lit que le profil de bailleur.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Chaque bailleur que `GET /api/owners?filter[status]=active` propose est accepté par la création et par le transfert.
- [x] AC2 — Un membre du personnel au profil de bailleur `draft`, `inactive` ou `blocked` → 422 `property.owner_not_in_agency`, par les deux routes.

## Hors périmètre

- La marque « gardé par l'agence » (P342.01).

## Notes d'implémentation

- L'amendement d'ADR-0036 était déjà écrit par le porteur.
- Ablation : avec le refus du personnel, le cas AC1 rend 422 à la création ; les trois cas d'AC2 restent verts.
