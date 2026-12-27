---
id: TCK-3373
title: "Une candidature annulée, refusée ou expirée ne mène plus au bail"
status: done
phase: P2
family: applicatif
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#5-booking"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [baux, candidatures, back, front, pistes]
---

## Objectif utilisateur

L'agent ne crée pas un bail sur les termes d'une candidature qui n'existe plus, et sait quoi faire à la place.

## Contexte

Réf : **P281.09** du fichier de pistes, `validé`. Critère accordé : V7 (quelles réservations mènent au bail). La création vérifiait le bien et le locataire de la réservation, jamais son statut.

## Décision du porteur

> `POST /api/leases` refuse un `booking_id` dont la candidature est `cancelled`, `rejected` ou `expired`, par un 422 sur `booking_id` posé dans `LeaseService::prepare()` à côté du contrôle du locataire, avec un texte qui dit que la candidature est close et que le bail peut se créer sans elle ; le formulaire ouvert par un lien ou un brouillon gardé le dit dès l'ouverture et mène au formulaire vierge ; `confirmed`, `pending`, `completed` et le séjour ne changent pas ; le témoin `cancelled` de `BailTireDUneCandidatureTest` devient le test du refus, voulu par cette décision ; tests : les trois statuts clos → 422 et aucun bail, les quatre cas admis → 201 ; `docs/features.md` aligné en session après livraison

## Reste à faire

`docs/features.md` (§ 1.4, « Créer le bail depuis une candidature acceptée »), à aligner en session après livraison.

## Contrat de données

- `POST /api/leases`, et l'aperçu du contrat qui rejoue les mêmes contrôles : 422 `errors.booking_id` sur une candidature close.

## Contraintes strictes (métier)

- « Candidature » se lit sur `kind = application` : un séjour ou une offre, même annulé, garde son sort d'avant.

## Delta à produire

- [x] `LeaseService::prepare()` et `errors.lease.booking_closed` (`fr`, `en` ; `wo` porte le français).
- [x] Front : avis à l'ouverture et lien vers `/app/leases/new` ; refus de `booking_id` lisible au formulaire.

## Critères d'acceptation

- [x] AC1 — `cancelled`, `rejected`, `expired` : 422 sur `booking_id`, aucun bail ; sans `booking_id`, le bail se crée.
- [x] AC2 — `confirmed`, `pending`, `completed`, et le séjour : 201.
- [x] AC3 — Ouvert sur une candidature close : l'avis et le lien, sans formulaire.
- [x] AC4 — Close pendant la saisie : l'avis s'ajoute, la saisie reste ; le refus de l'API se lit.

## Hors périmètre

- Reprendre le bien et le locataire de la candidature dans le formulaire vierge.

## Notes d'implémentation

- `booking_id` est une valeur du formulaire sans champ à l'écran : `useApiForm` y posait le 422, et rien ne s'affichait. Le message sort désormais avec l'erreur générale.
- Les autres tests de `BailTireDUneCandidatureTest` montent une réservation de nature `stay`, le défaut de la fabrique ; ceux de ce ticket posent `kind`.
- Ablations : contrôle retiré → 3 rouges sur 12 ; condition sur `kind` retirée → 1 rouge (séjour annulé) ; formulaire démonté à la clôture, et refus non affiché → 1 rouge chacun.
