---
id: TCK-3777
title: "Le dialogue « Vendu » dit que les engagements s'annulent"
status: done
phase: P1
family: front
estimate: XS
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-327--bien-vendu-archivé-ou-indisponible-avec-des-engagements-ouverts"
tags: [front, properties, pistes]
---

## Objectif utilisateur

Le dialogue dit ce que le statut « Vendu » fait déjà.

## Contexte

Réf : **P327.10** du fichier de pistes. `AnnuleLesEngagementsDeSonObjet` annule les engagements d'un bien `sold` (ADR-0130 § 7) ; le dialogue le taisait. Critère accordé : V7, mineur.

## Décision du porteur (déléguée)

> le dialogue « Passer ce bien en « Vendu » ? » dit que les engagements s'annulent : `bienLoue.sold.corps` gagne à la fin « S’il reste des engagements en cours sur ce bien dans vos conversations, ils seront annulés. » ; `bienLoue.demandes.aide` ne parle plus que de sa liste : « Rien de cette liste n’est refusé ni annulé d’office. Cochez ce que vous voulez clore : chaque personne est prévenue. » ; textes en `fr` et `en`, texte français en `wo` ; le dialogue « Loué » ne parle pas des engagements, que ce statut n'annule pas ; aucun changement de comportement ni d'API ; tests : dialogue « Vendu » → la phrase y est, dialogue « Loué » → elle n'y est pas ; reste : la même phrase au dialogue d'archivage, avec P327.02 ; les interventions ouvertes dans la liste et le même dialogue depuis la question de disponibilité, avec P327.04 ; prévenir ou non le bailleur

## Reste à faire

- la même phrase au dialogue d'archivage, avec P327.02 ; les interventions ouvertes dans la liste et le même dialogue depuis la question de disponibilité, avec P327.04 ; prévenir ou non le bailleur

## Hypothèses (mode sans humain)



## Delta attendu

- [x] Textes `bienLoue.sold.corps` et `bienLoue.demandes.aide`, en `fr` et `en` ; texte français en `wo`.

## Critères d'acceptation

- [x] Dialogue « Vendu » → la phrase y est.
- [x] Dialogue « Loué » → elle n'y est pas.

## Hors périmètre

- Aucun changement de comportement ni d'API.

## Notes d'implémentation

- Le rouge avant correctif tient lieu d'ablation : le correctif n'est fait que de ces deux textes.
