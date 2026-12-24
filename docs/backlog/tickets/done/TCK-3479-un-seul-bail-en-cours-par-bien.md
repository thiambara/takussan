---
id: TCK-3479
title: "Un bien n'a qu'un bail en cours à la fois : la création prévient, l'activation refuse"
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
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-281--écrans-de-préparation-face-à-lécriture-qui-les-suit"
tags: [back, front, baux, pistes]
---

## Objectif utilisateur

Un logement n'est jamais loué deux fois aux mêmes dates, et l'agent l'apprend avant de créer le bail.

## Contexte

Réf : **P281.02** du fichier de pistes, `validé`. Critère accordé : V7 (prévenir ou refuser, et la colocation). Décision d'architecture : ADR-0148, déjà écrite par la session. Deux baux aux mêmes dates devenaient tous deux `active`, avec deux échéanciers.

## Décision du porteur

> prévenir puis refuser : à la création, le formulaire dit le bail qui occupe déjà le bien aux dates choisies et sa fin, sans bloquer le brouillon ; à l'activation, 409 sous le verrou du bien si un autre bail `active` ou `terminating` partage des dates avec celui-ci (fin effective du préavis comprise, comme TCK-2747), le renouvellement et son bail d'origine exceptés ; en colocation, chaque chambre est un bien rattaché à son parent par `parent_id`, sans exception à la règle ; `leases/defaults` rend le bail qui occupe ; les baux déjà actifs ensemble ne sont pas touchés ; tests : dates communes → avis puis 409, baux qui se suivent, renouvellement et deux chambres d'un même parent → acceptés ; spec : ADR-0148, écrite ou amendée par la session

## Contrat de données

- `GET /api/leases/defaults` : clé neuve `ongoing_leases` (`id`, `reference_number`, `start_date`, `end_date` effective), les baux `active` et `terminating` du bien.
- Activation (papier, seconde signature par code, renouvellement né `active`) : 409 `lease.property_already_leased`, code neuf en trois langues.

## Delta à produire

- [x] `App\Services\Lease\BauxEnCours` : la règle, et la fin effective d'un bail, que `BookingService::bauxQuiOccupent()` lit aussi.
- [x] `LeaseService::completeActivation()`, `LeaseSignatureService::sign()` et `LeaseRenewalService::renew()` : le bien est verrouillé avant le bail.
- [x] `CreateLeaseForm` : l'avis sous les dates.
- [x] Tests : `UnSeulBailEnCoursTest`, `CreateLeaseForm.bien-deja-loue.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Un jour partagé avec un bail `active` ou `terminating` : l'activation rend 409, le bail garde son statut, aucun contrat ni échéancier n'est écrit.
- [x] AC2 — Deux baux qui se suivent, un départ effectif avant le début, un renouvellement et son bail d'origine, deux chambres d'un même logement : acceptés.
- [x] AC3 — Le formulaire dit le bail en cours et sa fin quand les dates se croisent, et le brouillon se crée quand même.

## Hors périmètre

- L'annulation d'un préavis (`EarlyTerminationService`) rend sa fin au bail : si le bien a été reloué entre-temps, deux baux en cours se croisent de nouveau. La décision ne vise que l'activation.
- L'envoi en signature ne prévient pas : un contrat peut partir puis être refusé à la seconde signature.
- Les baux déjà actifs ensemble ne sont pas touchés (décision).

## Notes d'implémentation

- Hypothèse : une vente (`type = sale`) ne loue pas le logement. Elle ne refuse rien et n'est pas refusée ; sans cela, une vente active, sans date de fin, bloquerait pour toujours la location du bien, et un logement loué ne se vendrait plus.
- Hypothèse : un renouvellement né `active` (sans signature) est une activation. Un bail échu dont le bien a été reloué ne se renouvelle donc pas aux mêmes dates.
- Le bail en cause n'est pas nommé dans le 409 : le locataire qui signe par code le lit aussi.
- `CommissionLedgerTest::test_a_line_is_floored_to_the_currency_unit` activait deux baux aux mêmes dates sur un même bien ; le second suit maintenant le premier.
- `wo` porte le texte français (wolof en pause).
- Ablations, chacune remise : refus retiré de l'activation → 7 rouges ; du renouvellement → 1 ; ventes comptées → 1 ; ancien verrou de `sign()` → 1 ; exception du bail d'origine retirée → 7 dans `LeaseRenewalOverlapTest` ; écran : avis retiré → 2, vente non exceptée → 1, fin ignorée → 1.
