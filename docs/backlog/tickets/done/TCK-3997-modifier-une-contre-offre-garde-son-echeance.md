---
id: TCK-3997
title: "Modifier une contre-offre garde son échéance"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-347--valeurs-quun-geste-envoie-doffice-sans-lire-celle-de-lobjet"
tags: [front, reservations, contre-offre, pistes]
---

## Objectif utilisateur

L'agence corrige le montant ou le message d'une contre-offre sans raccourcir le délai du client.

## Contexte

Réf : **P347.03** du fichier de pistes. « Modifier la contre-offre » reprenait le montant et le message, mais repartait toujours à trois jours : une offre valable jusqu'au 10 décembre tombait au 15 novembre.

## Décision du porteur (déléguée)

> quand on modifie une contre-offre en cours, la feuille offre une pastille de plus, « Garder le {date} », placée la première et choisie d'avance : envoyée ainsi, elle renvoie le `valid_until` de l'offre en cours tel quel, et l'aide « Jusqu'au … » dit cette date ; les pastilles 3, 7, 15 et 30 jours restent et comptent depuis aujourd'hui ; si l'échéance de l'offre en cours est absente ou passée, pas de pastille de plus et le défaut de 3 jours reste ; une première contre-offre ne change pas ; rien ne change dans l'API ; texte neuf en `fr` et `en`, texte français en `wo` ; tests : message seul modifié → `valid_until` inchangé, pastille « 7 jours » choisie → aujourd'hui + 7, offre échue → aujourd'hui + 3

## Delta à produire

- Pastille « Garder le {date} », première et choisie d'avance quand l'échéance en cours n'est pas passée.
- Textes `fr` et `en`, texte français en `wo`.
- Tests : `BookingDetail.offre.tck-2876.test.tsx`.

## Critères d'acceptation

- [x] Message seul modifié → `valid_until` inchangé, et l'aide dit cette date.
- [x] « 7 jours » choisi → aujourd'hui + 7.
- [x] Échéance passée ou absente → pas de pastille de plus, aujourd'hui + 3.
- [x] Première contre-offre inchangée.

## Hors périmètre

- L'API.

## Notes d'implémentation

- Une échéance qui tombe aujourd'hui n'est pas passée : elle vaut jusqu'au soir à Dakar, et l'API l'admet.
- La pastille s'ajoute dans la feuille : `VALIDITES_DE_CONTRE_OFFRE` ne porte que des durées. Le schéma admet `garder` en plus.
