---
id: TCK-3150
title: "La fiche d'un document rafraîchit son lien signé avant qu'il expire"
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
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [web, documents, medias, pistes]
---

## Objectif utilisateur

La personne qui garde la fiche d'un document ouverte télécharge encore son fichier une heure plus tard.

## Contexte

Réf : **P260.08** du fichier de pistes.

TCK-1024 a fait rafraîchir les requêtes qui portent une URL signée, et laissé de côté celle de la fiche, qui n'en
affichait alors aucune. Depuis, « Télécharger » et l'aperçu ouvrent son `file_url`, signé pour 30 min.

## Contrat de données

`GET /api/documents/{id}?include=versions`, inchangé.

## Direction UX / Artistique

Rien de neuf à l'écran.

## Contraintes strictes (métier)

- Même réglage que la liste et les versions (TCK-1024).
- Une relecture automatique en panne ne retire pas la fiche déjà lue ; un refus (403) ou une absence (404) la remplace.

## Delta à produire

- [x] La requête de la fiche, que lit aussi l'aperçu du coffre de l'agence, se rafraîchit avant l'expiration du lien.
- [x] La fiche reste à l'écran quand cette relecture tombe en panne.
- [x] Tests : `url-signee.tck-1024` et `DocumentDetailClient.refus.tck-2807`.

## Critères d'acceptation

- [x] AC1 — La requête de la fiche se relit à un intervalle plus court que les 30 min du lien.
- [x] AC2 — Relecture en 500 : la fiche reste ; relecture en 403 : le refus s'affiche.

## Hors périmètre

- La signature au clic, laissée au porteur par TCK-1024.

## Notes d'implémentation

- Le second point du delta n'était pas dans la piste. La fiche remplaçait tout son contenu par l'erreur, même avec un
  document déjà lu : une relecture toutes les 15 min aurait fait perdre un formulaire ouvert à la première coupure.
- Ablations, trois mutants, tous rouges : réglage retiré ; toute erreur remplace la fiche ; aucune ne la remplace.
- Le clic sur un lien expiré n'a pas été joué dans un navigateur.
