---
id: TCK-3272
title: "Une photo que le disque refuse ne se dit plus illisible, et la panne est rapportée"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#27-médias--fichiers"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-272--ligne-sans-fichier-fichier-perdu--ce-qui-reste-quand-le-disque-des-médias-échoue"
tags: [medias, photos, biens, back, pistes]
---

## Objectif utilisateur

L'annonceur dont une photo n'a pas pu être enregistrée sait qu'elle est bonne et qu'il peut la renvoyer.

## Contexte

Réf : **P272.07** du fichier de pistes. Toute erreur, panne du disque comprise, se disait « image illisible » et n'était rapportée nulle part.

**Décision du porteur** : « une panne d'enregistrement se distingue d'une image illisible, dans la même réponse 422 par photo (contrat de TCK-676 gardé) : code `photo_storage_failed`, exception rapportée, aucune ligne laissée, photos saines du lot gardées ; message, en `fr` : « Cette photo n'a pas pu être enregistrée. Réessayez dans un moment. », en `en` : « This photo could not be saved. Please try again in a moment. », et le texte français en `wo` ; `photo_unprocessable` ne reste que pour une image que le décodeur refuse ; tests : image tronquée → `photo_unprocessable`, disque en échec → `photo_storage_failed` et une exception rapportée, lot mêlé → les bonnes photos restent »

## Contrat de données

- `POST /api/properties/{property}/media` : 422 par photo inchangé dans sa forme (`errors["photos.N"]`) ; un second message possible.

## Contraintes strictes (métier)

- `photo_unprocessable` ne dit que le refus du décodeur.
- Les photos saines du lot restent, une photo en échec ne laisse aucune ligne.

## Delta à produire

- [x] `PropertyMediaController::addPhoto()` rend le média ou le code de l'échec, et rapporte la panne.
- [x] `errors.media.photo_storage_failed`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Image tronquée → message de `photo_unprocessable`, rien de rapporté.
- [x] AC2 — Disque en échec, à l'original ou à la miniature → message de `photo_storage_failed`, une exception rapportée, aucune ligne.
- [x] AC3 — Lot mêlé → les bonnes photos restent.

## Hors périmètre

- Les autres dépôts d'images (état des lieux, intervention).

## Notes d'implémentation

- Le décodeur refuse par `CouldNotLoadImage` ou `UnsupportedImageFormat` (`spatie/image`) : ce sont les deux seules exceptions qui restent `photo_unprocessable`.
- L'effacement d'une photo en échec est isolé : un disque qui le refuse aussi faisait sortir un 500 au milieu du lot.
- Avant correctif : 2 rouges. Ablation du seul rapport : 2 rouges. La distinction du décodeur n'a pas eu d'ablation séparée.
