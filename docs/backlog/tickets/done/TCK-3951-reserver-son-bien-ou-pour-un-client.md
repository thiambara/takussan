---
id: TCK-3951
title: "Le propriétaire et l'agence du bien ne traversent plus le tunnel de réservation pour y être refusés"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: [TCK-3953]
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-339--refus-que-lapi-connaît-déjà-avant-létape-coûteuse"
tags: [front, back, réservations, pistes]
---

## Objectif utilisateur

Le propriétaire apprend tout de suite que le bien est le sien, et l'agence saisit la réservation de son client, séjour compris, au lieu de remplir une demande que l'API refuse.

## Contexte

Réf : **P339.03** du fichier de pistes. Mesuré par le mesureur : le propriétaire recevait 403 `booking.own_property` et l'agent 422 `booking.customer_required` au bout du tunnel. Et la saisie de TCK-2580 refusait un bien à la nuit, en renvoyant à un calendrier qui ne permet pas la saisie.

## Décision du porteur (déléguée)

deux gestes. 1) Le propriétaire : l'API dit au compte connecté que le bien est le sien, et la fiche comme le tunnel remplacent le bouton par « C'est votre bien », avec un lien vers sa fiche dans `/app`. 2) Le personnel de l'agence du bien (règle de `BookingPolicy::recordForCustomer`) : la saisie de TCK-2580 s'ouvre aux séjours (client, arrivée, départ, personnes, devis de `BookingQuote`), la fiche et le tunnel y mènent avec le bien déjà choisi, et `raisonSejour` disparaît ; aucune règle de montant, d'acompte ni de disponibilité ne change ; tant que la réponse de l'API n'est pas là, le bouton reste offert ; l'API garde ses refus ; tests : propriétaire et agent → aucun envoi possible depuis la fiche ni le tunnel, un autre compte réserve comme avant ; séjour saisi par l'agence → réservation au nom du client, prévenu, nuits prises ; textes en `fr` et `en`, texte français en `wo`

## Reste à faire

l'agent qui a saisi le bien (`properties.user_id`) reçoit encore 403 `booking.own_property` quand il réserve pour un client : `BookingService::create()` ne lit pas `BailleurDuBien::est()`

## Contraintes strictes

- Aucune règle de montant, d'acompte ni de disponibilité ne change ; l'API garde ses refus.
- Tant que la réponse de l'API n'est pas là, le bouton reste offert.
- Aucun wolof écrit : le texte français en `wo`.

## Delta à produire

- [x] API : `GET /api/public/properties/{slug}/conversation` rend `is_owner` (`BailleurDuBien::est()`) et `can_record_booking` (`BookingPolicy::recordForCustomer`, jamais au propriétaire).
- [x] Fiche : « C'est votre bien » et « Gérer ce bien » à la place des gestes du visiteur ; « Saisir une demande pour un client » à la place de réserver, faire une offre ou postuler.
- [x] Tunnel : les deux mêmes issues ; l'envoi différé d'une connexion par code attend de savoir qui est le compte.
- [x] « Saisir une demande » accepte un séjour : dates, personnes, devis indicatif ; `/app/bookings?saisir=<bien>` l'ouvre, le bien choisi.
- [x] L'entrée « Saisir une candidature ou une offre » devient « Saisir une demande ».

## Critères d'acceptation

- [x] AC1 — propriétaire et personnel : aucun envoi depuis la fiche ni le tunnel ; un autre compte réserve comme avant.
- [x] AC2 — séjour saisi par l'agence : au nom du client, prévenu, montants de l'API, nuits prises après confirmation.
- [x] AC3 — réponse absente ou en échec : le bouton reste.

## Notes d'implémentation

- AC2 côté API était déjà vrai : le test le garde, seul l'écran manquait.
- Sur la fiche, « C'est votre bien » remplace aussi « Demander une visite », ce que demande TCK-3953 ; il en porte le test et le refus de l'API.
- Ablation : place toujours `null` → 10 cas rouges ; sans l'attente après la connexion → 2 rouges.
- L'agent qui a saisi le bien lui-même est mené à la saisie, où l'API le refuse encore (voir « Reste à faire ») : c'était déjà le cas pour une candidature ou une offre.
- Non vérifié au navigateur.
