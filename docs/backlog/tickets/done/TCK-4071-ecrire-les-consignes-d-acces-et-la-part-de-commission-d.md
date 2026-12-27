---
id: TCK-4071
title: "Écrire les consignes d'accès et la part de commission d'un agent"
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
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#8-propertycollaborator"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-371--champs-acceptés-avec-un-défaut-quaucun-écran-nenvoie"
tags: [front, maintenance, biens, commissions, pistes]
---

## Objectif utilisateur

Deux champs que l'API accepte et que le produit utilise se remplissent enfin à l'écran.

## Contexte

Réf : **P371.01**, **P371.02** du fichier de pistes. Le prestataire lisait des consignes que personne ne pouvait écrire ; le grand livre lisait une part que personne ne pouvait fixer.

## Décision du porteur (déléguée)

> Le contact d'urgence n'est pas demandé tant que rien ne s'en sert.

## Contraintes strictes (métier)

- Les droits restent ceux de l'API : `can_assign` pour les consignes, présence de `commission_share` pour la part.

## Delta à produire

- [x] `ConsignesDAcces` sur les deux fiches d'intervention.
- [x] `PartDeCommission` sur la ligne de chaque agent.
- [x] `docs/models-spec.md` : la somme des parts est bien contrôlée à l'écriture.

## Critères d'acceptation

- [x] AC1 — Consignes ajoutées ou vidées → `PATCH` avec le texte ou `null` ; refus affiché, saisie gardée ; rien pour qui n'assigne pas.
- [x] AC2 — « 12,5 » → 12.5 envoyé ; 120 → bouton fermé ; refus du plafond lu sous le champ ; aucun champ pour le bailleur.

## Hors périmètre

- Ajouter un collaborateur, saisir des devis concurrents ou rattacher un bien à un autre : fonctions sans écran, pas des champs oubliés.
- Le contact d'urgence : donnée personnelle sans usage.
