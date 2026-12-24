---
id: TCK-3425
title: "Un lien de partage dont le fichier ne se lit pas ne perd plus sa place, et le dit"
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
    - "docs/features.md#110-documents--contrats"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-289--lire-un-fichier-absent-ou-illisible-sur-le-disque-des-médias"
tags: [documents, partage, medias, back, front, pistes]
---

## Objectif utilisateur

Le destinataire d'un lien de partage ne perd pas son unique ouverture sur un téléchargement qui échoue, et sait quand le fichier n'existe plus.

## Contexte

Réf : **P289.03** du fichier de pistes. La place se prenait avant d'ouvrir le fichier : absent ou illisible, le téléchargement rendait 500 et épuisait un lien à une place.

**Décision du porteur (déléguée)** : « le téléchargement d'un lien de partage vérifie le fichier et prépare sa réponse avant de prendre une place, par la même mise à jour conditionnelle (TCK-3154) ; fichier absent → 404 `document.file_missing`, rapporté, compteur inchangé, `HEAD` compris ; disque en panne → l'erreur d'aujourd'hui, compteur inchangé, et la page garde « Réessayez dans un instant. » ; la page reconnaît `document.file_missing` par son code, avant le cas 404, et affiche le titre « Fichier indisponible » et le texte « Le fichier de ce document n'est plus disponible. Écrivez à l'expéditeur pour qu'il vous l'envoie à nouveau. » (en `en` : « File unavailable », « This document's file is no longer available. Ask the sender to send it to you again. » ; texte français en `wo`) ; tests : fichier absent → 404 codé et compteur à 0, panne → compteur à 0 puis téléchargement réussi une fois le disque revenu, plafond et téléchargements simultanés inchangés, page → le texte neuf et non « Lien introuvable » »

## Contrat de données

- `GET|POST|HEAD /api/share/{token}/download` : 404 `document.file_missing` quand le fichier n'est plus sur le disque.

## Contraintes strictes (métier)

- La place reste prise avant l'envoi, par la même mise à jour conditionnelle (TCK-3154) : le plafond tient entre deux téléchargements simultanés.
- Un disque qui ne répond pas n'est pas un fichier absent.

## Delta à produire

- [x] `DocumentShareLinkController::download()` prépare la réponse, puis prend la place ; absence → 404 codé et rapporté.
- [x] `ShareReception` : état « Fichier indisponible », lu au code avant le cas 404.
- [x] Textes `shareReception.fileMissing*` en `fr`, `en`, et le texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Fichier absent → 404 `document.file_missing`, rapporté, compteur à 0, `HEAD` compris ; fichier remis → téléchargement réussi.
- [x] AC2 — Panne du disque → 500, compteur à 0 ; disque revenu → téléchargement réussi.
- [x] AC3 — Plafond et téléchargements croisés inchangés.
- [x] AC4 — La page affiche le texte neuf, et non « Lien introuvable ».

## Hors périmètre

- La fiche du lien (`GET /api/share/{token}`), qui rend toujours le nom et la taille d'un document au fichier perdu.
- Le message d'API de `document.file_missing` (« Aucun fichier n'est joint à ce document. »), que la page ne montre pas.

## Notes d'implémentation

- Aucun appel au stockage de plus sur un téléchargement sain : la présence ne se vérifie qu'après un échec, comme `ArchiveDuCoffre::ouvrir()` (TCK-3270).
- `Tests\Support\RemoteDiskFake::pendantUnePanne()` joue une panne de disque, puis rend le disque sain ; les tickets voisins de l'angle 289 s'en servent.
- Ablation : place prise avant la réponse → 2 rouges ; distinction absence / panne retirée → 1 rouge ; page d'origine → 1 rouge.
