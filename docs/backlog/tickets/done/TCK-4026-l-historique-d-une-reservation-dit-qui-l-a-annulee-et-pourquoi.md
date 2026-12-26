---
id: TCK-4026
title: "L'historique d'une réservation dit qui l'a annulée et pourquoi"
status: done
phase: P2
family: applicatif
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#5-booking"
  adr:
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-348--ce-que-lécran-dit--journalisé--ou--enregistré--et-ce-que-le-journal-rend"
tags: [back, front, reservations, notifications, pistes]
---

# TCK-4026 — Qui a annulé la réservation, et pourquoi

## Objectif utilisateur

Le personnel et le bailleur relisent sur la fiche qui a annulé une réservation et pourquoi. Le client sait que l'agence ou le bailleur a annulé, et lit le motif quand il lui a été annoncé.

## Contexte

Réf : **P348.02** du fichier de pistes. La feuille confirme « Le motif est enregistré dans l'historique », et l'historique disait seulement « Annulée », y compris pour un refus.

## Décision du porteur

> l'historique de la fiche d'une réservation annulée dit qui a annulé, d'après `cancellation_by` (le client, le bailleur, l'agence), puis le motif entre guillemets s'il y en a un, au personnel et au bailleur du bien qui ouvrent la fiche ; une réservation refusée s'y lit « Refusée », avec le motif gardé, et non plus « Annulée » ; sans motif, la ligne n'en montre pas, et sans `cancellation_by`, elle reste « Annulée » ; le client lit qui a annulé et « Refusée », le motif quand c'est lui qui a annulé, et celui de l'agence ou du bailleur pour les seules annulations faites après la livraison : la réservation garde, à l'annulation, une marque disant que le motif est partagé, jamais posée sur une ligne passée, et sans elle l'API ne sert plus au client le motif d'un autre ; la feuille d'annulation dit à l'agence et au bailleur, avant l'envoi, que le client lira le motif ; l'avis d'annulation au client porte ce motif quand il est partagé ; textes en `fr` et `en`, texte français en `wo` ; tests, au téléphone et au bureau : annulée avec motif → auteur et motif lus par le personnel et le bailleur ; annulée par l'agence après la livraison, lue par le client → auteur et motif, à l'écran et dans l'avis ; annulée avant → auteur sans motif, ni dans la réponse de l'API ; annulée par lui → son motif ; refusée → « Refusée » ; sans motif → aucun guillemet

## Contrat de données

- `bookings.metadata.cancellation_reason_shared` : vrai quand l'agence ou le bailleur annule avec un motif, à partir de ce ticket. Aucune migration.
- `BookingResource.cancellation_reason` : nul pour le client quand le motif est d'un autre et n'est pas partagé, refus compris.
- `booking.cancelled` : paramètre facultatif `reason`, au client avec compte seulement.

## Contraintes strictes

- La marque ne se pose jamais sur une ligne passée.
- Le SMS à un client sans compte ne porte aucun texte libre (TCK-3619).

## Delta à produire

- `Booking::motifDAnnulationPour()`, `BookingService::cancel()`, `NotifyOnBookingCancelled`, `body_link` de l'avis.
- `BookingDetail.tsx` (historique), `FeuilleDeDecision.tsx` (annonce).
- Tests : `MotifDAnnulationPartageTest`, `BookingDetail.motif-d-annulation.tck-4026.test.tsx`.

## Critères d'acceptation

- [x] Annulée avec motif → auteur et motif lus par le personnel et le bailleur.
- [x] Annulée par l'agence ou le bailleur après la livraison → auteur et motif lus par le client, à l'écran et dans l'avis.
- [x] Annulée avant → auteur sans motif, ni dans la réponse de l'API.
- [x] Annulée par le client → son motif. Refusée → « Refusée ». Sans motif → aucun guillemet.
- [x] Au téléphone (390) comme au bureau (1280).

## Hors périmètre

- L'avis des autres parties, inchangé.
- L'export de ses données par la personne (`DataExportBuilder`) rend toujours la ligne entière de ses réservations, motif compris : c'est le droit d'accès, pas un écran.

## Notes d'implémentation

- La marque vit dans `metadata`, comme `rejection` (TCK-2874) : aucun client ne l'écrit, et la ressource ne la sert pas.
- À un client sans compte, la feuille dit qu'il lira le motif s'il ouvre un compte : son SMS ne le porte pas.
- Le client se reconnaît fiche supprimée comprise ; sans cela, il passait pour un autre lecteur.
