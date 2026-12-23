---
id: TCK-3204
title: "Restaurer une version repose son échéance et vide la vérification"
status: done
phase: P1
family: full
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
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-260--coffre-de-documents"
tags: [back, front, documents, prestataires, pistes]
---

## Objectif utilisateur

Qui restaure une ancienne version d'une pièce voit la vraie échéance de ce fichier, et reçoit ses rappels à temps.

## Contexte

Réf : **P260.05** du fichier de pistes.

TCK-2300 a posé la règle pour l'envoi d'une version et laissé la restauration de côté.

## Décision du porteur

> au remplacement, l'échéance du document se garde dans les propriétés de la version sortante ; à la restauration, sous le même verrou que l'envoi, l'échéance de la version restaurée est reposée, ou vidée si elle n'est pas connue, et la vérification est vidée et journalisée (`document_verification_reset`) ; une pièce de profil est refusée par `document.profile_piece_not_versioned`, livré dans le même ticket ; une assurance sans échéance ne vaut plus « Assuré » ; test : le scénario mesuré rend 2026-12-28

## Contraintes strictes (métier)

- Une version archivée avant ce ticket n'a pas d'échéance connue : la restaurer vide l'échéance.
- Restaurer la version déjà active ne change rien.
- L'écran n'offre pas « Restaurer » là où l'API le refuse.

## Delta à produire

- [x] `DocumentVersionService` : `EXPIRY_PROPERTY` sur la version sortante ; `restoreVersion()` suit la règle de l'envoi.
- [x] `ServiceProviderProfile::liveInsuranceDocuments()` : une échéance est exigée.
- [x] Fiche et bibliothèque de l'agence : « Restaurer » suit la même condition que « Ajouter une version ».
- [x] Tests : `DocumentVersionVerificationTest`, `ServiceProviderInsuredBadgeTest`, `DocumentDetailClient.abilities.test`.

## Critères d'acceptation

- [x] AC1 — Échéance dans 5 jours, version 2 à un an, restauration de la version 1 : l'échéance dans 5 jours revient, et
  celle à un an si l'on restaure la version 2.
- [x] AC2 — La vérification est vidée et journalisée.
- [x] AC3 — Échéance inconnue : vidée. Version déjà active : rien ne change.
- [x] AC4 — Pièce de profil : 422, et l'écran n'offre pas le geste.
- [x] AC5 — Le verrou du document est pris avant la lecture des versions.
- [x] AC6 — Assurance sans échéance : pas « Assuré » ; jusqu'au dernier jour inclus : « Assuré ».

## Hors périmètre

- « Vos pièces » ne demande pas l'échéance d'une assurance : un prestataire qui la dépose là n'est « Assuré » qu'après
  avoir ajouté, depuis la fiche du document, une version qui porte une échéance.
- Le renvoi d'une pièce par « Vos pièces » (`ProfilePieces::upsert`) garde l'échéance du fichier précédent.

## Notes d'implémentation

- La vérification et l'échéance se remplacent en un seul endroit, `replaceServedFile()`, pour les deux gestes.
- Sept ablations côté API et une côté écran, toutes rouges. Les deux gestes simultanés ne sont pas joués : le test
  épingle l'ordre des requêtes.
