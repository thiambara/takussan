---
id: TCK-3537
title: "Une contre-offre ouverte tient l'offre d'achat jusqu'à la fin de sa validité"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#5-booking"
  adr:
    - "docs/adr/0110-la-candidature-et-l-offre-portent-leurs-conditions-et-leur-dossier.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, front, reservations, offres, pistes, adr-0110]
---

## Objectif utilisateur

Le client à qui l'agence contre-propose a bien jusqu'à la date annoncée pour répondre, et l'agence garde son délai après un refus.

## Contexte

Réf : **P299.02** du fichier de pistes, `validé`. Critère accordé : V7 (quand une offre expire si l'agence a contre-proposé). L'amendement d'ADR-0110 du 2026-12-24 est déjà écrit par la session ; ce ticket l'implémente.

## Décision du porteur (déléguée)

> tant qu'une contre-offre est ouverte (`pending`, `valid_until` non passé), aucune des deux expirations automatiques (seuil de l'agence, échéance propre de l'offre) ne ferme l'offre, et `responseDeadline` rend la fin de validité de la contre-offre ; après un refus du client ou l'échéance de la contre-offre, le seuil de l'agence repart de cet instant ; la date choisie par le client (`offer_expires_at`) reste alors un plafond, tandis qu'une échéance par défaut, que personne n'a choisie, ne coupe pas avant ce délai (48 h si le seuil de l'agence est à 0) ; `expire-now` ne change pas ; tests : contre-offre à 31 h valable trois jours → offre ouverte à 49 h, et acceptée ; refus → l'offre reste ouverte le temps du seuil, puis expire ; contre-offre échue → de même ; date du client passée au moment du refus → l'offre expire ; `expires_at` par défaut passé pendant la contre-offre → l'offre ne se ferme pas ; sans contre-offre → rien ne change ; ADR-0110 amendé

## Delta à produire

- [x] `BookingExpirationService::responseDeadline()` rend la fin de validité d'une contre-offre ouverte ; close, le seuil repart de `BookingCounterOffer::closeLe()`.
- [x] `expire()` rejuge l'échéance sous verrou pour les deux raisons automatiques ; `manual` ne change pas.
- [x] Le balayage du seuil écarte en requête les offres encore tenues (`scopeCloseApres`).
- [x] `BookingResource::CHAMPS_DE_L_ECHEANCE` gagne `kind` et `offer_expires_at` ; la liste du front les demande.
- [x] Tests : `BookingCounterOfferTest`.

## Critères d'acceptation

- [x] AC1 — Contre-offre à 31 h, valable trois jours : l'offre est ouverte à 49 h, `response_deadline` dit la fin de validité, et le client accepte.
- [x] AC2 — Refusée ou échue : l'offre reste ouverte le temps du seuil, puis expire.
- [x] AC3 — La date choisie par le client, passée au moment du refus, fait expirer l'offre ; une échéance par défaut ne coupe pas avant le seuil (48 h si le seuil est à 0).
- [x] AC4 — `expire-now` ferme toujours ; sans contre-offre, rien ne change.

## Hors périmètre

- La spec (`docs/features.md`, § 1.3) ne dit pas encore qu'une contre-offre suspend l'expiration : à reporter par `/sync-specs`.
- La validité d'une contre-offre, un jour entier, n'est pas repoussée par une fenêtre de maintenance (déjà hors périmètre de TCK-3524).

## Notes d'implémentation

- Une échéance `expires_at` saisie par le personnel sans `offer_expires_at` ne se distingue pas en base d'une échéance par défaut : elle est traitée comme telle.
- Le filtre en requête ne sert pas qu'à la vitesse : sans lui, cent offres tenues remplissent le paquet et rien d'autre n'expire. `expire()` reste le juge, ce qui couvre une contre-offre faite pendant le balayage.
- Un `fields[bookings]` qui omet `offer_expires_at` rend désormais `response_deadline` nul : le seul lecteur en champs réduits est la liste du front, mise à jour ici (`requetes-du-front.json` régénéré).
- Ablation : sans le filtre, 2 rouges ; sans le contrôle sous verrou, 4 ; sans le plafond du client, 1.
