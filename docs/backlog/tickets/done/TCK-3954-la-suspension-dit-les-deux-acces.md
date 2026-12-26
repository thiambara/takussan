---
id: TCK-3954
title: "Suspendre ou réactiver un membre aussi bailleur : la confirmation nomme les deux accès"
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
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-342--une-personne-deux-profils-dans-la-même-agence"
tags: [back, front, equipe, bailleur, suspension, pistes]
---

## Objectif utilisateur

L'administrateur qui suspend une personne à la fois du personnel et bailleur sait, avant d'envoyer, qu'il coupe ses deux accès.

## Contexte

Réf : **P342.08** du fichier de pistes. La suspension prend tous les profils de la personne dans l'agence (TCK-587) ; aucun écran ne le disait.

## Décision du porteur

> la suspension continue de prendre tous les profils de la personne dans l'agence (TCK-587), et la réactivation de les rendre ; quand la personne est à la fois du personnel et bailleur de l'agence, la confirmation le dit avant l'envoi, depuis la page Équipe comme depuis la fiche du bailleur : son accès à l'équipe et son accès de bailleur sont coupés ensemble, et elle ne pourra plus donner son accord sur ses propres biens d'ici là ; la confirmation de réactivation dit de même que les deux reviennent ; une personne qui ne tient qu'un profil garde le texte actuel ; aucun droit ni aucun statut ne change ; tests : double → la phrase nomme les deux accès sur les deux écrans, à la suspension et à la réactivation ; agent seul et bailleur seul → texte actuel ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- API : `suspension_includes_staff_access` sur `GET /api/owners/{id}`, jugé par la règle même de la suspension (`TeamMemberSuspensionService::changes()`).
- Front : une phrase de plus dans la confirmation, sur la page Équipe et sur la fiche du bailleur.

## Critères d'acceptation

- [x] Agent et bailleur, administrateur et bailleur : la phrase nomme les deux accès, à la suspension et à la réactivation, sur les deux écrans.
- [x] Agent seul, bailleur seul : le texte actuel.
- [x] Un second profil que le geste ne change pas (bailleur parti, autre agence, agent resté actif) : le texte actuel.

## Notes d'implémentation

- La phrase suit ce que le geste change, et non les profils tenus : un bailleur parti (`inactive`) n'est ni coupé ni rendu.
- Ablation : sans le branchement des deux écrans, 5 tests rougissent (3 sur Équipe, 2 sur la fiche) ; sans la clé de l'API, `OwnerProfileShowTest` rougit.
- `wo` porte le texte français (wolof en pause).
