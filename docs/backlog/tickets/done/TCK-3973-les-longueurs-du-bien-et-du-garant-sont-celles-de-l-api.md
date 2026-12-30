---
id: TCK-3973
title: "Le titre d'un bien et l'identité d'un garant ont au formulaire les longueurs de l'API, sans erreur 500"
status: done
phase: P2
family: applicatif
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#3-property"
    - "docs/models-spec.md#27-guarantor-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-343--valeurs-inchangées-que-lenregistrement-rejuge"
tags: [back, front, biens, baux, pistes]
---

## Objectif utilisateur

L'agent réenregistre un bien ou un garant que l'API a déjà accepté, et copie un bien au titre long.

## Contexte

Réf : **P343.07** du fichier de pistes. Les deux schémas du front étaient plus courts que l'API ; un titre de 249 à 255 caractères rendait 500 à la création, et une copie dépassait la colonne.

## Décision du porteur (déléguée)

> élargir les seules longueurs à celles de l'API : titre du bien à 255 (schéma, et `maxLength` de `PropertyForm` et de `StepFinition`), prénom, nom, profession, employeur et lien du garant à 255 ; dans le même lot, côté API, le slug créé avec un bien garde au plus 248 caractères du titre avant son suffixe de 7, sans toucher aux slugs existants, car un titre de 249 à 255 caractères rend aujourd'hui 500 à la création ; la duplication raccourcit le titre d'origine pour que le titre et son suffixe tiennent dans 255, suffixe gardé entier ; le message du titre trop long ne cite plus 200 : le schéma prend le texte existant `maintenance.titleTooLong`, et la clé `property.titleTooLong`, sans lecteur, est retirée des trois langues ; le prix et la ville restent exigés ; tests : création à 255 → 201, copie d'un titre de 250 → 201 avec un titre de 255 au plus qui finit par « (copie) », bornes du garant et du bien ; reste : le téléphone libre et les notes de plus de 1 000 caractères du garant

## Delta à produire

- API : slug créé avec au plus 248 caractères du titre ; la duplication raccourcit le titre d'origine, pas le suffixe.
- Front : titre du bien à 255 (schéma et les deux champs), cinq champs du garant à 255 ; `property.titleTooLong` retirée des trois langues.

## Critères d'acceptation

- [x] Création d'un bien au titre de 248 et de 255 caractères → 201 ; un titre dont le slug est plus long que lui aussi.
- [x] Copie d'un titre de 250 caractères → 201, 255 au plus, finit par « (copie) » ; un suffixe envoyé de 50 caractères reste entier.
- [x] Titre du bien et champs du garant : 255 passent, 256 sont refusés.
- [x] Les slugs existants ne changent pas (test de TCK-618).

## Reste à faire

- le téléphone libre et les notes de plus de 1 000 caractères du garant

## Notes d'implémentation

- La coupe porte sur le slug, pas sur le titre : « œ » en rend deux lettres, et 200 caractères de titre suffisaient à dépasser la colonne.
- Avant le correctif : 4 rouges à l'API (500), 6 au front.
