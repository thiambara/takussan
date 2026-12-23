---
id: TCK-3245
title: "Une demande sur un bien supprimé ne s'accepte plus et ne se paie plus"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: [TCK-3243]
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#3-property"
  adr:
    - "docs/adr/0139-une-fiche-lit-ses-gestes-sur-l-api-policy-et-etat-compris.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-267--écritures-jugées-sur-un-parent-mis-en-corbeille"
tags: [reservations, paiement, corbeille, back, front, pistes]
---

## Objectif utilisateur

Personne n'accepte ni ne paie une demande sur un bien qui n'existe plus ; qui supprime un bien sait quelles demandes l'attendent encore.

## Contexte

Réf : **P267.06** du fichier de pistes. P130.04 interdit déjà de supprimer un bien à réservation confirmée ; le même état s'obtenait dans l'autre ordre.

**Décision du porteur** : « la confirmation d'une demande dont le bien est supprimé est refusée par `422 booking.property_deleted`, posé dans `conflitALaConfirmation()`, ce qui couvre l'agence, la contre-offre acceptée par le client (l'offre reste en attente) et l'aptitude `confirm` ; le refus et l'annulation restent permis au personnel ; message, en `fr` : « Ce bien a été supprimé : la demande ne peut plus être acceptée. Refusez-la pour prévenir le client. », en `en` : « This property has been deleted: the request can no longer be accepted. Decline it to let the client know. », et le texte français en `wo` ; au client, l'écran dit seulement que le bien n'est plus disponible ; à la suppression d'un bien, l'écran dit combien de demandes en attente il porte, sans bloquer ; tests : confirmation et contre-offre → 422, refus et annulation → 200, bien en place inchangé ; le client ne peut plus payer un séjour en attente dont le bien est supprimé : l'ouverture du paiement est refusée par `422 booking.property_deleted` et l'écran n'offre plus le geste ; un paiement déjà parti chez l'opérateur suit la règle existante, sans perte d'encaissement ; test : bien supprimé → 422 et aucun paiement ouvert, bien en place inchangé »

## Contrat de données

- `POST /api/bookings/{booking}/confirm`, `POST …/counter-offers/{id}/accept`, `POST …/payments` (client), `POST /api/booking-payments/{id}/initiate` : `422 booking.property_deleted`.
- `GET /api/bookings` et `GET /api/bookings/{booking}` : `property_deleted` (booléen), quand le bien est chargé.
- À la suppression : `GET /api/bookings?filter[property_id]=…&filter[status]=pending`, son `meta.total`.

## Direction UX

- Fiche, personnel et bailleur : le message du refus à la place d'« Accepter ». Client : « Ce bien n'est plus disponible. », sans paiement ni acceptation ; il peut encore décliner et annuler.
- Dialogue de suppression : le nombre de demandes en attente, sous la phrase.

## Contraintes strictes (métier)

- Un paiement déjà ouvert chez l'opérateur s'encaisse comme avant : seule l'ouverture est refusée.
- Le client ne lit jamais « Refusez-la pour prévenir le client ».

## Delta à produire

- [x] Une seule règle d'état, lue par la confirmation, le paiement du client et la passerelle.
- [x] `property_deleted` servi ; fiche, carte du client et dialogue de suppression.
- [x] Textes `fr`, `en`, et français en `wo`.

## Critères d'acceptation

- [x] AC1 — Confirmation et contre-offre acceptée : 422, la demande et la contre-offre restent en attente ; refus et annulation : 200.
- [x] AC2 — Client : aucun paiement créé ni ouvert sur le bien supprimé ; bien en place, inchangé.
- [x] AC3 — Le paiement déjà ouvert chez l'opérateur s'encaisse après la suppression.
- [x] AC4 — La fiche et la carte n'offrent ni acceptation ni paiement, et disent pourquoi à chacun dans ses mots.
- [x] AC5 — Le dialogue de suppression dit le nombre de demandes en attente et ne bloque pas.

## Hors périmètre

- Contre-proposer sur un bien supprimé, et l'enregistrement d'un paiement par le personnel.

## Notes d'implémentation

- Une règle, `GestesDeLaReservation::demandeSansBien()` : en attente ET bien supprimé. Un séjour confirmé sur un bien supprimé (données anciennes) se règle encore.
- La passerelle la juge avant de rendre un checkout déjà ouvert ; la vérification et le webhook n'y passent pas, l'encaissement en cours aboutit.
- `whenLoaded` rend `null` sur une relation chargée à `null` : `property_deleted` passe par `when(relationLoaded)`.
- Le message de l'API parle à l'agence : au client, l'écran le remplace (`REFUS_DITS_AU_CLIENT`).
- Le compte du dialogue se lit à son ouverture ; les tests des menus qui n'ont pas de client de requêtes doublent ce composant.
- La phrase du client est aussi dans `payments.gateway` : lire `bookings` depuis le hook de paiement l'aurait fait manquer dans quatre sections (vu par `check:i18n-namespaces`).
- Ablation, API (règle toujours fausse) : 3 rouges sur 9. Écran (`demandeSansBien` toujours faux) : 5 rouges sur 28.
- Textes : `wo` porte le français. Non joué : la fiche au navigateur.
