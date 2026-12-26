---
id: TCK-3962
title: "Un équipement refusé ou fusionné sort du brouillon d'annonce à la reprise"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3382, TCK-3960]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#10-tag"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-344--brouillons-gardés-longtemps-dont-les-choix-ne-valent-plus"
tags: [front, publication, amenities, pistes]
---

## Objectif utilisateur

L'auteur d'une annonce reprise la publie avec ses équipements encore valables, même si la console en a refusé ou fusionné un entre-temps.

## Contexte

Réf : **P344.02** du fichier de pistes. L'API refuse la liste entière pour un seul équipement refusé ou absent. Le brouillon le gardait tant qu'on ne touchait pas au champ, si bien que « Publier » échouait à chaque essai. Le contrat est écrit par TCK-3382 (catalogue lu, un équipement qu'il ne sert plus tombe) ; TCK-3656 fait de même pour le quartier.

## Delta à produire

- [x] À la reprise, une fois le catalogue lu, l'assistant retire de `tag_ids` les identifiants que le catalogue ne sert pas ou sert refusés, quelle que soit l'étape rouverte.

## Critères d'acceptation

- [x] AC1 — brouillon `[7, 8, 999]`, catalogue servant 7 et 8 (refusé) : l'envoi et le brouillon portent `[7]`.
- [x] AC2 — catalogue illisible (`null`) : les trois partent.

## Reste à faire

dire à la reprise qu'un équipement du brouillon a été retiré

## Hors périmètre

- L'API et la modération des équipements ne changent pas.

## Notes d'implémentation

- L'effet suit l'abonnement de l'enregistrement automatique : le brouillon du serveur est corrigé aussi, et la reprise suivante n'a plus rien à retirer.
- `PropertyWizard.en-ligne.tck-2602.test.tsx` jouait un échec partiel avec un équipement absent de son catalogue vide : il reçoit le catalogue qui le sert.
- Ablations : sans l'effet → AC1 rouge ; `null` traité comme vide → AC2 rouge ; statut `rejected` non écarté → AC1 rouge.
