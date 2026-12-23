---
id: TCK-3134
title: "La fiche d'une personne n'offre un geste de dépannage que si l'API l'accepte sur cette cible"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  adr:
    - "docs/adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md"
    - "docs/adr/0047-niveaux-d-operateur-plateforme.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-254--console-super-admin-refondue-et-impersonation"
tags: [front, console, support, pistes, adr-0142]
---

## Objectif utilisateur

L'opérateur du support ne voit, sur la fiche d'une personne, que les gestes de dépannage que l'API lui accordera.

## Contexte

Réf : **P254.03** du fichier de pistes.

ADR-0142 § 2 : rien de ce que la console affiche ne mène à un refus. Or l'API refuse les gestes de dépannage sur un
opérateur à qui n'est pas `super_admin` (`platform.target_is_operator`), et sur un `super_admin` à tout le monde
(`support.target_super_admin`). La fiche ne tenait compte que d'une partie de ces refus.

## Contraintes strictes (métier)

- Aucun droit ne change dans l'API.
- Une seule règle pour tous les gestes, au bureau comme au téléphone.

## Delta à produire

- [x] Une règle unique (lecteur × cible) pour « Fermer toutes les sessions », « Fermer » d'une session et « Débloquer ».
- [x] La phrase « Gestes réversibles : chacun demande un motif » ne s'affiche qu'à côté d'un geste.
- [x] Test : la table niveau du lecteur × niveau de la cible, sur les deux écrans.

## Critères d'acceptation

- [x] AC1 — Un `support` ne voit aucun de ces gestes sur un `viewer`, un `support` ou un `super_admin`.
- [x] AC2 — Un `super_admin` les voit sur un `viewer` ou un `support`, jamais sur un `super_admin`.
- [x] AC3 — Rien ne change sur une personne qui n'est pas opératrice.

## Hors périmètre

- Faire rendre la règle par l'API, comme `can_impersonate` : `operator` et le niveau du lecteur suffisent au front.
- Les gestes du menu « ⋯ », qui jugent déjà la cible.

## Notes d'implémentation

- Un compte d'opérateur verrouillé garde au bureau la carte « Dépannage », qui dit jusqu'à quand, sans bouton.
- Ablations, quatre mutants, tous rouges : clause `super_admin` retirée ; clause « autre opérateur » retirée ; ancienne
  condition remise sur « Fermer » d'une session ; ancienne condition remise sur « Débloquer » de l'en-tête.
