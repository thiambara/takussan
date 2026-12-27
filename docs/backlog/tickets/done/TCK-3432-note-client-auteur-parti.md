---
id: TCK-3432
title: "Suivi client : un agent parti ou suspendu n'efface plus ses notes"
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
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#33-customernote-"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-290--règles-daccès-écrites-hors-des-policies-face-à-la-fiche-du-même-objet"
tags: [back, crm, autorisation, pistes, adr-0031]
---

## Objectif utilisateur

L'agence garde l'historique de ses clients quand un agent la quitte.

## Contexte

Réf : **P290.05** du fichier de pistes. `CustomerNoteController::destroy` ne jugeait que l'auteur de la note : un agent au profil retiré ou suspendu, à qui la fiche et ses notes rendent 403, effaçait encore les siennes (204).

## Contraintes strictes (métier)

- ADR-0031 § 3 et son amendement du 2026-10-24, § B : un profil non actif ne confère rien, et l'auteur ne garde que ce que son appartenance lui laisse.
- Aucun droit neuf : une note ne s'efface toujours que par son auteur.

## Delta à produire

- [x] `CustomerNoteController::destroy` exige `view` sur la fiche, comme `index` et `store`, avant la règle d'auteur.
- [x] Tests dans `CustomerNoteTest`.

## Critères d'acceptation

- [x] AC1 — Auteur au profil retiré, ou suspendu : 403, note gardée.
- [x] AC2 — Auteur en poste : 204, note effacée.
- [x] AC3 — Collègue qui lit la fiche sans être l'auteur : 403, note gardée.

## Hors périmètre

- Le droit de l'administrateur d'effacer la note d'un agent : un choix de produit, que la piste met à part.

## Notes d'implémentation

- `view` se juge avant le contrôle d'appartenance de la note à la fiche : qui ne lit pas la fiche reçoit 403, sans apprendre si la note existe.
- Ablation : `authorize` retiré, les 2 cas d'auteur parti rougissent ; règle d'auteur retirée, le cas du collègue rougit.
