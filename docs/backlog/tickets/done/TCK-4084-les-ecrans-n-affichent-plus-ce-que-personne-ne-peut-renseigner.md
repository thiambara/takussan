---
id: TCK-4084
title: "Les écrans n'affichent plus ce que personne ne peut renseigner"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md"
  models:
    - "docs/models-spec.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-384--colonnes-affichées-que-rien-nécrit"
tags: [documents, annuaire, front, api, pistes]
---

## Objectif utilisateur

Aucun statut ni aucune donnée affichée ne dépend d'une colonne que rien n'écrit.

## Contexte

Réf : **P384.01**, **P384.02**, **P384.03** du fichier de pistes. Seules les données de démonstration remplissaient ces colonnes : en vrai, l'écran attendait pour toujours.

## Décision du porteur (déléguée)

> Le statut « à vérifier » s'efface au lieu d'ouvrir une vérification que l'ADR-0144 ferme.
>
> L'ancienneté se retire ; la ville vient des biens publiés.

## Contraintes strictes (métier)

- Ne pas ouvrir la vérification des documents, fermée par ADR-0144 § 5.
- « Vérifié » reste affiché s'il est posé.

## Delta à produire

- [x] Badges, filtre et comptes « à vérifier » retirés du coffre, de la fiche et de la vue d'agence.
- [x] `years_of_experience` et `stats.years` retirés de la fiche publique d'agent.
- [x] `PublicProfileFacts::villePrincipale()` sert la ville des deux fiches.

## Critères d'acceptation

- [x] AC1 — Document non vérifié → aucun statut d'attente.
- [x] AC2 — Agent sans adresse, biens à Dakar → « Dakar » sur sa fiche.

## Hors périmètre

- Un parcours de vérification des documents.
- Une saisie de la date d'embauche.
