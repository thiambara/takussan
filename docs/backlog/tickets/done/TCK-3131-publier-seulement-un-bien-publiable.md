---
id: TCK-3131
title: "« Publier » n'est offert que sur un bien publiable, à qui peut le publier"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3129]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [front, api, biens, publication, pistes, adr-0139]
---

## Objectif utilisateur

Personne ne se voit proposer une publication que l'API refuse toujours, ni une étape qu'il ne peut pas finir.

## Contexte

Réf : **P257.04** du fichier de pistes.

Les menus offraient « Publier » sur un bien loué ou vendu, que l'API refuse (422 `property.cannot_publish`). Au
téléphone, la barre du bien menait un bailleur sans `properties.publish` à un aperçu sans bouton de publication, et
offrait « Modifier l'annonce » sans lire le droit de modifier.

## Contraintes strictes (métier)

- ADR-0139 : l'aptitude compte l'état ; l'écran ne relit pas le statut.
- Un bien loué ou vendu repasse d'abord « Disponible » : ce geste reste offert à qui peut modifier et publier.

## Delta à produire

- [x] `abilities.publish` faux sur un bien loué ou vendu (`GestesDuBien`, TCK-3129), lu par les deux menus.
- [x] `gestesDeLaBarre` : « Publier l'annonce » sous `abilities.publish`, « Modifier l'annonce » sous `abilities.update`.
- [x] Une barre sans geste n'est pas rendue.

## Critères d'acceptation

- [x] AC1 — Sur un bien loué ou vendu, `abilities.publish` est faux et `make_available` vrai pour son auteur agent.
- [x] AC2 — Sur un bien loué, les menus n'ont ni « Publier » ni « Dépublier », et gardent « Disponible ».
- [x] AC3 — Le bailleur sans `properties.publish` n'a pas « Publier l'annonce » dans la barre.

## Hors périmètre

- Un bailleur dont le rôle a reçu `properties.publish` : la barre l'amène encore à l'aperçu, qui n'a pas de bouton de
  publication ; il publie par « ⋯ ».

## Notes d'implémentation

- Ablation : l'état retiré d'`abilities.publish`, deux tests d'API rouges ; l'ancienne barre remise, deux cas rouges.
