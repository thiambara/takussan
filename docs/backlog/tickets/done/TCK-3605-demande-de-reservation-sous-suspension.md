---
id: TCK-3605
title: "Agence suspendue : une demande de réservation ne se paie plus, s'annule, et expire avec le bon motif"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3601]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
    - "docs/features.md#15-transactions--paiements"
  models: []
  adr:
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-295"
tags: [back, reservations, paiements, suspension, pistes]
---

## Objectif utilisateur

Le client n'engage pas d'argent sur une demande que l'agence ne peut plus accepter, il peut s'en retirer, et il sait pourquoi elle a expiré.

## Contexte

Réf : **P295.04** du fichier de pistes. ADR-0048, amendement du 2026-12-25, points 2 et 3.

Depuis la mesure, TCK-3468 a fermé le paiement par le client d'un **séjour** en attente, agence active comprise (422 `booking_payment.booking_not_confirmed`, `abilities.pay` faux). Restait la ligne attendue du personnel sur une **candidature** ou une **offre** en attente, encore payable en ligne.

## Décision du porteur

> agence `suspended` : (1) le premier paiement d'une demande encore `pending` est refusé avec un code propre, sur la route, le lien porteur et dans `abilities.pay` ; une réservation `confirmed` reste payable ; (2) décision 151 : le client annule sa demande ou sa réservation, sous les règles d'annulation habituelles ; (3) l'avis d'expiration ne dit plus que l'agence n'a pas répondu à temps, mais qu'elle est suspendue ; un paiement déjà ouvert suit son cours, et le remboursement d'un acompte attend la levée comme aujourd'hui ; tests : demande en attente → paiement refusé et annulation 200, réservation confirmée → solde accepté, agence active → inchangée ; spec : ADR-0048 § 5, écrite ou amendée par la session

## Contraintes strictes (métier)

- Un paiement déjà ouvert (ligne créée par le client, ou checkout émis) suit son cours.
- Le client seul annule, sous les règles d'annulation habituelles.

## Delta à produire

- [x] Le premier paiement d'une demande `pending` n'est plus exempté du verrou : 423 `agency.suspended`, et `pay` faux sur la ligne.
- [x] `bookings.cancel` par le client reste ouvert dans l'agence suspendue.
- [x] Avis d'expiration du client : motif propre, sans l'invitation à refaire une demande.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Agence suspendue, demande `pending` : payer → 423 pour les trois natures ; annuler → 200.
- [x] AC2 — Réservation `confirmed` → paiement accepté, `abilities.pay` vrai, annulation 200.
- [x] AC3 — Paiement déjà ouvert sur une demande → suit son cours.
- [x] AC4 — Agence active → inchangé, y compris le texte de l'avis.

## Hors périmètre

- Le lien porteur : `PublicPaymentLinkController` ne sert que des loyers, aucune réservation n'y passe.
- Le remboursement d'un acompte, qui attend la levée.

## Notes d'implémentation

- Le refus d'un premier paiement est le 423 du verrou, pas un code neuf : la demande perd seulement son exemption. Agence active, un séjour garde son 422 `booking_payment.booking_not_confirmed`.
- « Déjà ouvert » reprend la définition de TCK-3468 (`GestesDeLaReservation::dejaOuvert`), sortie en une méthode et lue aux deux endroits.
- L'état de l'agence est capturé quand l'avis est construit : l'avis part en file, et une levée entre-temps aurait rendu le mauvais motif. La propriété a un défaut, pour les avis déjà en file au déploiement.
- Ablation : sans le correctif, 5 rouges sur 8 ; avec, 78 verts sur les dix classes jouées.
- Le wolof porte le texte français.

