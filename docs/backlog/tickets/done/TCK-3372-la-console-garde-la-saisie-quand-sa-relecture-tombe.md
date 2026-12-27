---
id: TCK-3372
title: "La console garde la saisie en cours quand sa relecture tombe en panne"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-284--écran-démonté-par-la-lecture-dont-il-dépend"
tags: [front, resilience, saisie, pistes]
---

## Objectif utilisateur

L'opérateur qui règle un paramètre, motive un rejet KYC ou écrit le texte d'un quartier garde ce qu'il a tapé quand la
lecture de la page se refait et échoue.

## Contexte

Réf : **P284.04** du fichier de pistes. `EtatDeLecture` remplaçait son contenu dès qu'une erreur était posée, sans savoir si
une réponse avait déjà été lue. La file KYC se relit seule toutes les 7,5 min.

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Une panne garde la dernière réponse ; un refus (403) ou une absence (404) la remplace (TCK-3160).

## Delta à produire

- [x] `EtatDeLecture` reçoit `donnee`, obligatoire, et juge par `erreurRemplaceLEcran`.
- [x] Tous ses appelants la donnent ; `TextesDuLieu`, hors de la brique, suit la même règle.

## Critères d'acceptation

- [x] AC1 — Paramètres, motif de rejet KYC, chapeau d'un quartier : la saisie reste après une relecture en 503.
- [x] AC2 — Une relecture en 403 remplace l'écran.
- [x] AC3 — Un premier chargement en échec montre toujours l'échec et « Réessayer ».

## Hors périmètre

- Santé, tâches en échec, planificateur, intégrations : `erreur={x.data ? null : x.error}` garde le contenu même sur un refus.
- `PropertyModerationDetail`, `StatementDetail`, `agency-detail` ont encore leur propre branche `isError ||`.

## Notes d'implémentation

- `donnee` est obligatoire : facultative, un appelant qui l'oublie retrouverait le défaut sans rien qui le signale.
- Clôture de période : `donnee={null}` voulu, un aperçu d'argent non relu ne reste pas à l'écran.
- Ablation : correctif retiré, 6 tests rougissent (3 pour la brique, 1 par écran), 65 restent verts.
