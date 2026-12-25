---
id: TCK-3646
title: "Une photo de bien ajoutée ou retirée par `/api/media` repasse par la file de l'agence"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0043-avis-cible-eligibilite-moderation-et-verrou-plateforme.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, biens, moderation, medias, pistes]
---

## Objectif utilisateur

L'agence qui modère ses annonces ne voit pas en ligne une photo qu'elle n'a pas validée, quelle que soit la route qui l'a ajoutée ou retirée.

## Contexte

Réf : **P310.05** du fichier de pistes. L'ADR-0043 (amendement du 2026-11-16) fait d'une photo ajoutée ou supprimée une réécriture, qui annule l'approbation et remet le bien en file. Seule la route propre du bien l'appliquait : par `POST /api/media` et `DELETE /api/media/{m}`, le bien restait en ligne et approuvé.

## Delta à produire

- [x] `MediaController::store` et `destroy` signalent à `PropertyRewriteModeration` une photo de bien, après l'écriture.
- [x] Trois cas dans `PropertyRewriteModerationTest`.

## Critères d'acceptation

- [x] AC1 — Un agent ajoute, puis un agent retire, une photo par la route générique : le bien passe en file, comme par la route du bien.
- [x] AC2 — Une photo ajoutée par qui modère l'agence, ou une pièce jointe (`documents`) d'un bien, laisse le bien en ligne et approuvé.

## Hors périmètre

- La suppression générique de pièces justificatives (P310.06) : au porteur.

## Notes d'implémentation

- Le bien se lit avant l'effacement du média : la relation `model` n'est plus sûre après.
- Ablations, une rouge chacune : l'appel de l'ajout, celui du retrait, le tri de la collection.
