---
id: TCK-3920
title: "Un lot de photos part sans attendre, et la fiche se relit une fois"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3916]
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-états-des-lieux--inventaires"
  adr:
    - "docs/adr/0155-le-succes-se-dit-des-la-reponse-la-relecture-suit.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-336--le-succès-dun-geste-dit-seulement-après-la-relecture-des-listes"
tags: [front, pistes]
---

## Objectif utilisateur

Sur place, avec un réseau faible, les photos partent l'une après l'autre et celles qui sont reçues sont dites envoyées.

## Contexte

Réf : **P336.05** du fichier de pistes. Chaque photo attendait la relecture de la fiche avant de quitter la file et de laisser partir la suivante ; réseau coupé à ce moment, une photo reçue restait « en envoi ».

## Décision du porteur (déléguée)

> chaque photo part dès que l'API a répondu à la précédente, toujours une par appel, sans attendre de relecture, et la fiche se relit une seule fois à la fin du lot, même si une photo a échoué ; dans le parcours de terrain, une photo reçue compte dans « envoyées », sa vignette reste en place sans l'aspect d'attente jusqu'à ce que la fiche la rende, sans jamais paraître deux fois, et elle ne retient plus ni « Terminer », ni « Enregistrer et quitter », ni l'avertissement de départ ; ailleurs (fiche de l'état des lieux, photos d'une intervention), une photo reçue sort de la sélection dès la réponse ; tous les appelants des deux crochets d'envoi gardent une relecture après leur lot ; sans texte neuf ; tests : trois photos et fiche retenue → trois envois, une relecture, la vignette ne disparaît pas ; réseau coupé pendant la relecture → aucune photo reçue en attente ni renvoyée ; échec au milieu du lot → les photos reçues se relisent, seules les autres se renvoient ; reste : « Réglages de bail », qui enregistre ses réglages un par un en attendant chaque relecture

## Reste à faire

« Réglages de bail », qui enregistre ses réglages un par un en attendant chaque relecture

## Contraintes strictes (métier)

- Toujours une photo par appel (TCK-2370).
- Une photo reçue ne repart jamais.
- Aucun texte neuf.

## Delta à produire

- [x] `useUploadInventoryRoomPhotos` et `useUploadMaintenancePhotos` ne relisent plus rien ; ils rendent `relire`, que l'appelant joue une fois à la fin du lot, échec compris.
- [x] `useFileDePhotos` : une photo reçue passe dans `recues` ; sa vignette reste, sans l'aspect d'attente, jusqu'à ce que la fiche la rende.
- [x] `InventoryDetail`, `MaintenanceGallery`, `MaintenanceCompleteForm`, `MaintenanceForm`, `SignalementDuLocataire` : `relire()` après le lot.

## Critères d'acceptation

- [x] AC1 — Trois photos, fiche retenue : trois envois, une relecture, trois vignettes, jamais en double une fois la fiche rendue.
- [x] AC2 — Réseau coupé pendant la relecture : aucune photo reçue en attente ni renvoyée, et la page se quitte sans avertissement.
- [x] AC3 — Échec au milieu du lot : la fiche se relit, seules les photos restées repartent.
- [x] AC4 — Tout écran qui emploie un des deux crochets relit après son lot (test de source).

## Hors périmètre

- « Terminer les pièces » attend toujours la relecture de la fiche avant le récapitulatif, qui mène à la signature : il doit montrer les pièces enregistrées. Ce n'est pas la photo qui le retient.

## Notes d'implémentation

- L'API rend toutes les photos de l'état des lieux après chaque envoi : la nôtre est la dernière née de sa pièce et de son élément, et cet identifiant évite de la montrer deux fois.
- Ce qui suit la réponse est hors du `try` de l'envoi : une réponse d'une forme inattendue y passait pour un échec, et la photo repartait (vu en test).
- Ablation : relecture remise après chaque envoi, attendue → 4 des 5 tests de comportement rougissent. « Réseau coupé » reste vert sous cette ablation.
