---
id: TCK-3571
title: "Joindre le mandat signé pendant qu'on modifie le mandat d'un bailleur n'efface plus la saisie"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-303--formulaires-recopiés-dune-lecture-quand-cette-lecture-se-relit-avec-succès-pendant-la-saisie"
tags: [front, bailleurs, mandat, saisie, pistes]
---

## Objectif utilisateur

Le personnel d'agence qui modifie un mandat peut joindre la pièce signée sans perdre ce qu'il vient de taper.

## Contexte

Réf : **P303.06** du fichier de pistes. Un effet reposait le formulaire à chaque nouvel objet `owner`, donc à chaque `router.refresh()`, même sans changement. Règles écrites : le commentaire de l'effet (« chaque ouverture ») et TCK-3166 (la relecture « garde l'état des composants, donc la saisie »).

## Delta à produire

- [x] Le formulaire part des valeurs de la fiche à son ouverture, et la relecture de la page n'y touche plus.
- [x] L'envoi se compare aux valeurs d'ouverture.

## Critères d'acceptation

- [x] AC1 — Jour tapé, page relue avec les mêmes données : la saisie reste.
- [x] AC2 — Annuler puis rouvrir : les valeurs de la fiche, relues comprises.
- [x] AC3 — Plafond changé entre-temps par un autre, jour seul touché : le `PATCH` ne porte que le jour.

## Hors périmètre

- Dire à la personne qu'une valeur a changé pendant l'édition (P303.09).

## Notes d'implémentation

- L'effet est remplacé par un composant monté à l'ouverture : il n'y a plus rien à reposer.
- Limite connue : rouvrir l'édition dans l'instant qui sépare l'enregistrement de la fin du `router.refresh()` montre encore les valeurs d'avant l'enregistrement, et la relecture ne les corrige plus. Annuler puis rouvrir suffit.
- Sans le correctif : 2 rouges. Envoi comparé à la fiche relue au lieu des valeurs d'ouverture : AC3 rouge.
