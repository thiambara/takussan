---
id: TCK-3200
title: "Un compte effacé ne laisse ni ses pièces, ni son nom sur celles que l'agence garde, ni lien qui y mène"
status: done
phase: P1
family: back
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#22-document-"
    - "docs/models-spec.md#29-documentsharelink-"
  adr:
    - "docs/adr/0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [back, documents, rgpd, pistes, adr-0044]
---

## Objectif utilisateur

La personne qui supprime son compte ne laisse derrière elle ni sa carte d'identité, ni un lien public qui la sert.

## Contexte

Réf : **P260.03** du fichier de pistes.

`AccountDeletionService` traitait les pièces des profils (TCK-1061), ni celles déposées sur le compte lui-même, ni les
liens de partage.

## Décision du porteur

> à l'effacement d'un compte, les liens qu'il a créés vers ses propres pièces sont révoqués, et les pièces déposées sur le compte sont supprimées, fichier compris ; seules restent celles que la loi ou un dossier d'agence impose, renommées sans nom de personne et datées pour leur purge, comme les pièces de profil ; test : aucun lien ne répond, aucun `Document` du compte ne porte le nom d'origine, une pièce d'un dossier d'agence reste renommée

## Contraintes strictes (métier)

- « Pièce d'un dossier d'agence » : déposée par la personne sur une fiche client, une réservation ou un bail dont elle
  est le client. Un document qu'un membre du personnel a rangé pour son agence n'en est pas une.
- « Comme les pièces de profil » : même commande, même durée (5 ans), mêmes types de vérification.
- Les liens créés par l'agence vers une pièce de son dossier restent ouverts.

## Delta à produire

- [x] `App\Services\Account\ErasedAccountDocuments`, appelé par `AccountDeletionService::anonymize()` et `endProfiles()`.
- [x] `Document::RELATION_ENDED_AT` : la date de fin, dans `metadata` (aucune migration).
- [x] `kyc:prune-ended-pieces` : purge aussi les pièces qui portent cette date.
- [x] Tests : `EffacementDesPiecesDuCompteTest`.

## Critères d'acceptation

- [x] AC1 — Pièce déposée sur le compte : ligne, fichier et liens partis, corbeille comprise ; la pièce d'un autre reste.
- [x] AC2 — Pièce de la personne sur sa fiche, sa réservation ou son bail : gardée, nom du document, du média et du
  fichier remplacés par le type, datée ; ses liens rendent 410, celui de l'agence 200.
- [x] AC3 — Pièce de profil : fichier renommé aussi, liens de la personne révoqués.
- [x] AC4 — Cinq ans après la date, la pièce d'identité part ; un document d'un autre type reste.
- [x] AC5 — Un document rangé pour l'agence par un membre du personnel garde son nom.

## Hors périmètre

- Les comptes déjà effacés avant ce ticket : aucun rattrapage.
- La description libre d'une pièce gardée, et le nom de fichier que gardent les lignes `document.version.*` du journal.
- La borne de l'échéance d'un lien côté API (cinq ans acceptés, 30 jours à l'écran).
- Les pièces qu'un bailleur a déposées sur son bien.

## Notes d'implémentation

- Les fiches client sont détachées au début de l'effacement : les pièces de dossier se relèvent avant, se traitent à la
  fin.
- Le fichier est copié sous le nom neutre, l'ancien n'est supprimé qu'après le commit. Laisser medialibrary déplacer le
  fichier à l'écriture de `file_name` le perdrait si la transaction échouait ensuite. D'où `saveQuietly()`.
- Les liens d'une pièce supprimée partent par la clé étrangère en cascade : ils rendent 404, pas 410.
- Sept ablations, sept rouges : suppression, filtre du déposant, révocation, branche de la réservation, écriture muette,
  suppression de l'ancien fichier, purge datée.
