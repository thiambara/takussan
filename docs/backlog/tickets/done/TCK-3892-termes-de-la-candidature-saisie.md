---
id: TCK-3892
title: "La saisie d'une candidature par l'agence demande la durée, le renouvellement et le revenu"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-332--deux-écrans-qui-créent-le-même-objet-dont-lun-envoie-un-corps-plus-court"
tags: [front, bookings, pistes]
---

## Objectif utilisateur

Les termes qu'une candidature montre, et dont le bail tire sa date de fin, sont ceux que quelqu'un a saisis.

## Contexte

Réf : **P332.05** du fichier de pistes. L'API accepte `term_months`, `renewable` et `declared_monthly_income` (ADR-0110 § 1 et 4), mais aucun écran ne les envoyait : elle écrivait 12 mois renouvelables.

## Décision du porteur

> la saisie d'une candidature par l'agence demande la durée en mois, préremplie à 12, et « renouvelable », coché, et les envoie en `term_months` et `renewable` ; la fiche et le bail repris lisent ces valeurs comme aujourd'hui ; une offre d'achat et un séjour ne montrent pas ces champs ; tests : saisie à 6 mois non renouvelable → les deux clés envoyées, fiche et date de fin du bail repris à 6 mois ; la même saisie demande le revenu mensuel du candidat, facultatif, envoyé en `declared_monthly_income`, chiffré et masqué comme ADR-0110 § 4 l'a décidé, le rapport au loyer servi au seul personnel de l'agence du bien ; test : revenu saisi → chiffré en base, masqué dans la ressource, rapport servi au personnel et à personne d'autre ; laissé vide → aucune clé envoyée ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] `SaisirUneDemande` : durée en mois (12), « Renouvelable » (coché) et revenu mensuel facultatif, pour une candidature seulement.
- [x] `corpsDeLaDemande` envoie les trois clés, et leurs 422 se lisent au champ.

## Critères d'acceptation

- [x] AC1 — 6 mois non renouvelables : les deux clés partent, et le bail repris finit au bout de 6 mois.
- [x] AC2 — Revenu vide : aucune clé. Revenu saisi : chiffré en base, masqué dans la ressource, rapport au loyer au seul personnel de l'agence.
- [x] AC3 — Une offre d'achat et un séjour ne montrent aucun de ces champs.

## Hors périmètre

- L'API et le défaut de 12 mois (ADR-0110 § 1), inchangés.
- Le report dans `docs/features.md` : `/sync-specs`.

## Notes d'implémentation

- Une durée vidée est refusée à l'écran : sans la clé, l'API écrirait ses 12 mois sans que personne ne l'ait dit.
- Le chiffrement, le masquage et le destinataire du rapport étaient déjà gardés par `BookingIncomeEncryptionTest` (POST de l'agent avec le revenu) : rejoué, non dupliqué.
