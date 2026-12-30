---
id: TCK-3619
title: "Un client sans compte apprend par SMS l'acceptation, le refus et l'annulation"
status: done
phase: P1
family: applicatif
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-2579, TCK-2873, TCK-2874]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-297--phrases-qui-promettent-un-avis-ou-son-canal-face-à-ce-que-le-code-envoie"
tags: [back, front, booking, notifications, pistes]
---

## Objectif utilisateur

Le client dont l'agence a saisi la demande apprend ce qu'elle devient, et l'agent ne lit jamais une promesse que l'API ne tient pas.

## Contexte

Réf : **P297.03** du fichier de pistes. Seul l'avis de saisie partait au téléphone de la fiche ; l'acceptation, le refus, l'annulation et la contre-offre ne visaient que le compte. Critère accordé : V7.

## Décision du porteur

> l'acceptation, le refus et l'annulation partent par SMS au téléphone de la fiche d'un client sans compte, par la voie de l'avis de saisie, avec le motif codé et jamais le message libre ; sans téléphone valide, l'écran dit « Ce client n'a pas de compte : prévenez-le vous-même. » ; la contre-offre ne lui est pas offerte, et l'écran dit pourquoi, l'API la refusant avec un code propre ; tests : client sans compte, avec et sans téléphone, client avec compte inchangé ; texte français en `wo`

## Contrat de données

- `BookingResource` : `customer_reach` (`account`, `sms`, `none`), servi avec les gestes (fiche, carte du fil), jamais au client lui-même.
- `LeaseResource.origin_booking` : la même clé, pour le dialogue d'abandon.

## Contraintes strictes (métier)

- Le message libre du personnel ne part jamais par SMS.
- Un client avec compte reçoit les mêmes avis, par les mêmes canaux et dans les mêmes mots.
- Un échec d'envoi ne casse pas la décision.

## Delta à produire

- [x] `booking.confirmed`, `booking.rejected` et `booking.cancelled` atteignent un contact sans compte ; texte SMS du refus avec son motif.
- [x] `POST /api/bookings/{booking}/counter-offers` : 422 `booking.counter_offer_customer_without_account`, et `abilities.counter_offer` faux.
- [x] `customer_reach` sur la réservation et sur la candidature d'origine d'un bail.
- [x] Écrans : feuille de décision, fiche de l'offre, dialogue d'abandon d'un brouillon.

## Critères d'acceptation

- [x] AC1 — sans compte, avec téléphone : un SMS à l'acceptation, au refus (motif codé, sans le message libre) et à l'annulation.
- [x] AC2 — sans compte ni téléphone valide : aucun envoi, et l'écran dit « Ce client n'a pas de compte : prévenez-le vous-même. »
- [x] AC3 — avec compte : avis inchangés, aucun envoi au téléphone de la fiche.
- [x] AC4 — la contre-offre à un client sans compte est refusée avec son code, n'est pas offerte, et l'écran dit pourquoi.

## Hors périmètre

- L'expiration d'une demande et la candidature non retenue (`booking.application_not_selected`), qui ne visent toujours que le compte.
- Une réponse à la contre-offre par lien signé.

## Notes d'implémentation

- **Le motif passe par une variante** (`sms_contact`, paramètre `contact_reason`), pas par le texte commun : le SMS d'un compte ne dit pas son motif, et il devait rester tel quel. Sans motif codé (l'abandon d'un brouillon n'en envoie pas), le client sans compte reçoit le texte de base.
- **WhatsApp** : la voie de l'avis de saisie choisit WhatsApp pour un contact qui y a consenti. La variante `contact` n'a pas de gabarit approuvé, donc le refus motivé retombe sur le SMS.
- **`BandeauAcceptee` reste muet** pour un client sans compte : rien sur la réservation ne distingue une acceptation d'avant ce ticket, qui ne l'a pas prévenu.
- `customer_reach` n'est jamais servi au client lui-même, ni dans une liste.
- **Ablations** (une à la fois, code rétabli ensuite) : 9 côté API et 9 côté front, chacune fait rougir au moins un test de `BookingDecisionSansCompteTest`, `BookingDetail.client-sans-compte` ou `AbandonnerLeBrouillon.tck-2764`.
- Hypothèse : un bien supprimé dont le client est injoignable dit aussi de le prévenir soi-même (« Refusez-la pour prévenir le client » était la même promesse).
- Pour `/sync-specs` : `docs/features.md` § 1.3 (lignes 193 et 198 au 2026-12-25) ne dit rien du client sans compte face à la décision et à la contre-offre.
