---
id: TCK-3264
title: "Un dépôt que le disque refuse ne laisse ni ligne, ni pièce, ni statut"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#27-médias--fichiers"
    - "docs/features.md#110-documents--contrats"
  models:
    - "docs/models-spec.md#42-kycdossier-"
    - "docs/models-spec.md#22-document-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-272--ligne-sans-fichier-fichier-perdu--ce-qui-reste-quand-le-disque-des-médias-échoue"
tags: [medias, kyc, documents, back, pistes]
---

## Objectif utilisateur

Quand un fichier ne s'enregistre pas, la personne voit une erreur et retrouve son dossier comme avant : elle peut renvoyer le fichier.

## Contexte

Réf : **P272.01**, **P272.03**, **P272.05**, **P272.08** et **P272.10** du fichier de pistes, une même cause et un même correctif. La médiathèque enregistre la ligne `media` avant d'écrire le fichier, et les disques R2 lèvent en cas d'échec : hors transaction, la ligne reste. TCK-3148 a fermé ce cas pour le dépôt d'un document.

## Contrat de données

Aucune route, aucun code de réponse ne change : le dépôt en panne rend toujours une erreur du serveur.

## Contraintes strictes (métier)

- Un dépôt en panne ne compte pas : ni pièce KYC, ni document, ni preuve, ni relevé, ni photo.
- Un remplacement en panne garde la pièce en place, son fichier, son nom et sa vérification.
- Un lot de photos d'intervention est entier ou n'est pas.
- Rien d'un dépôt en panne ne reste sur le disque public.

## Delta à produire

- [x] `KycWorkflowService::upload()` : `attach()` dans une transaction (P272.01).
- [x] `ProfilePieces::deposer()` : la pièce et son fichier en une transaction, pour les trois profils (P272.03).
- [x] `BookingDossierService::upload()` (P272.05), `PrivacyRequestController::update()` (P272.08).
- [x] `PayoutMethodService::attachBankStatement()`, `MaintenanceRequestService::addPhotos()` (P272.10).
- [x] `DepotEnTransaction::ranger()` : avatar et couverture de quartier, sur le disque public (P272.10).

## Critères d'acceptation

- [x] AC1 — Trois pièces d'agence en panne : aucune ligne, et `submit` rend 422 `kyc.documents_missing`.
- [x] AC2 — Bailleur, agent, prestataire : remplacement en panne → nom, vérification et fichier inchangés ; premier dépôt en panne → aucune pièce.
- [x] AC3 — Dossier de candidature en panne : ni document ni média, pièce toujours manquante.
- [x] AC4 — Preuve en panne : la demande reste ouverte, l'export ne cite aucune preuve.
- [x] AC5 — RIB, avatar, lot de photos, couverture envoyée ou importée : aucune ligne ; avatar et couverture, aucun fichier public, même quand la panne vient de la miniature.

## Hors périmètre

- Les lignes déjà en base (P272.09).

## Reste à faire

- Un test d'architecture qui refuse `toMediaCollection()` hors d'une transaction, avec ses exemptions nommées (proposé par P272.10 comme possible).

## Notes d'implémentation

- Dans chaque transaction, le fichier se range **en dernier** : une collection `singleFile` efface du disque le fichier remplacé dès l'ajout, et la base revient en arrière, pas le disque.
- La transaction ne retire pas un original déjà écrit. Sur le disque privé, `radar:purge` le balaie ; sur le disque public, rien : `DepotEnTransaction` l'efface avant l'annulation, retrouvé par l'`uuid` imposé (même procédé que TCK-676).
- `Tests\Support\DisqueEnPanne` : un disque dont l'écriture lève, en tout ou sur certains chemins, réparable.
- Ablation : transactions retirées des six gestes privés → 11 rouges sur 47 ; effacement public retiré → 3 rouges sur 5 (avatar, couverture envoyée et importée).
