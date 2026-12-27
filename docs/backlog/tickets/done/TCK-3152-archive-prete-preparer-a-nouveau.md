---
id: TCK-3152
title: "Une archive de documents déjà prête dit quand elle a été préparée et se redemande"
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
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#29-bis-documentvaultarchive-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [web, documents, paiements, archive, pistes]
---

## Objectif utilisateur

La personne dont le dossier a changé depuis la préparation de son archive le voit, et en obtient une à jour.

## Contexte

Réf : **P260.07** du fichier de pistes.

Une archive prête reste servie 24 heures. Tant qu'elle l'est, les deux écrans la téléchargent sans rien redemander, et
sans dire de quand elle date : une quittance ajoutée depuis y manque en silence.

## Décision du porteur (déléguée)

> sur le coffre et sur les quittances de la page des paiements, une archive prête reste téléchargeable d'un clic, avec la date et l'heure de sa préparation, et un geste secondaire « Préparer à nouveau » (« Prepare again ») en redemande une ; au téléphone, ce geste se place sous le bouton de téléchargement ; la durée de 24 h ne change pas

## Contrat de données

`GET` et `POST /api/me/document-vault/archives`, inchangés : `created_at` y est déjà, et une demande remplace déjà
l'archive terminée du même dossier.

## Direction UX / Artistique

Le téléchargement reste le geste principal. La date s'ajoute à la phrase « est prête ».

## Contraintes strictes (métier)

- « Préparer à nouveau » ne télécharge jamais l'ancienne archive.
- Il n'existe que sur une archive prête.
- Une demande refusée se dit, et l'archive prête reste offerte.

## Delta à produire

- [x] Coffre : la note datée et le geste.
- [x] Quittances de la page des paiements : la note datée et le geste.
- [x] Textes `fr` et `en` ; `wo` porte le français (wolof en pause).
- [x] Tests : `CoffreDeDocuments.archive-preparee.tck-2812`, `ToutTelechargerLesQuittances`.

## Critères d'acceptation

- [x] AC1 — Archive prête : la note dit la date et l'heure de préparation, et un clic la télécharge.
- [x] AC2 — « Préparer à nouveau » envoie une demande pour ce dossier, et rien ne se télécharge.
- [x] AC3 — Au téléphone, le geste est sous le bouton de téléchargement.
- [x] AC4 — Aucune archive, archive en cours ou échouée : le geste n'existe pas.

## Hors périmètre

- Comparer l'archive au dossier affiché, ou la refaire d'office : options écartées par la décision.
- La durée de 24 heures.

## Notes d'implémentation

- L'heure affichée est celle de la demande (`created_at`). Le contenu est jugé à la construction, un peu plus tard :
  un document ajouté entre les deux est dans l'archive alors que l'heure laisse croire que non, jamais l'inverse.
- Au bureau, le geste du coffre est avec la note et non à côté du titre : à 1280, la liste fait 367 px (mesuré par
  TCK-2812), et deux gestes n'y tiennent pas.
- Au téléphone, le dossier déplié ne montre ni le téléchargement ni « Préparer à nouveau » (déjà le cas du premier
  depuis TCK-2770) : la note reste, et les deux reviennent au repli.
- Ablations, sept mutants, tous rouges. Coffre : le geste télécharge, date retirée, geste non désactivé pendant une
  demande, geste offert hors de « prête ». Quittances : le geste passe par le téléchargement, date retirée, échec muet.
- Rendu non joué dans un navigateur.
- Les deux phrases `preteLe` répètent « 24 heures » : une clé neuve qui chiffre un délai s'inscrit au registre de
  `src/test/__tests__/promesses-de-delai.test.ts`, même quand elle double une clé qui y est déjà. Oublié à la livraison,
  rattrapé en réparation ; seul l'anglais rougissait (« for 24 hours »), « disponible 24 heures » n'a pas la forme gardée.
