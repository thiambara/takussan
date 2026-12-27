---
id: TCK-3753
title: "Le bailleur est avisé du bail que l'agence renouvelle"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  adr:
    - "docs/adr/0042-preuve-de-consentement-a-la-signature-du-bail.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-321--gestes-que-seul-un-événement-du-fil-annonce"
tags: [back, front, leases, notifications, pistes]
---

## Objectif utilisateur

Un bailleur sait pour quelle durée et à quel loyer son bail vient d'être renouvelé.

## Contexte

Réf : **P321.07** du fichier de pistes. Un renouvellement sans signature ne prévenait que le locataire ; le bailleur n'avait qu'une ligne dans le fil. La révision du loyer, elle, le prévient (TCK-2642).

## Décision du porteur

> quand le bail renouvelé naît `active` et que le bailleur n'en est pas l'auteur, un avis au bailleur par cloche et e-mail, sous l'interrupteur existant `lease_renewed`, sur le modèle de `NotifyLandlordOfRentReview` : référence, bien, nouvelles dates et loyer, avec un lien vers le nouveau bail ; l'événement `LeaseRenewed` porte l'auteur du geste ; rien de neuf quand une signature est exigée ; tests : renouvelé par l'agent, par le bailleur, et avec signature exigée ; textes en fr et en, le wolof portant le texte français

## Contrat de données

- Code d'avis neuf `lease.renewed_landlord` (référence, bien, début, fin, loyer ; cible : le nouveau bail), sous l'interrupteur `lease_renewed`.

## Contraintes strictes (métier)

- Seulement si le nouveau bail naît `active` et que le bailleur n'est pas l'auteur.
- Rien de neuf quand une signature est exigée.

## Delta à produire

- [x] `NotifyLandlordOfRenewal`, sur le modèle de `NotifyLandlordOfRentReview`.
- [x] `LeaseRenewed` porte l'auteur du geste.
- [x] Textes `fr`, `en` ; `wo` porte le texte français.
- [x] Tests : `LeaseRenewedNotificationTest`, `FormeDesDatesDeNotificationTest`, `NotificationRow.visite-sans-contact.tck-2717`.

## Critères d'acceptation

- [x] AC1 — renouvelé par l'agent : un avis au bailleur par cloche et e-mail, avec les dates et le loyer, qui mène au nouveau bail ; le locataire garde le sien.
- [x] AC2 — renouvelé par le bailleur : aucun avis pour lui.
- [x] AC3 — signature exigée : aucun avis « renouvelé ».

## Hors périmètre

- Les autres actes de l'agence sur un bail (angle 355).

## Notes d'implémentation

- Une date de fin absente choisit la variante `body_unnamed`, à l'API comme au front : jamais « — ».
- L'événement part dans la transaction du renouvellement : l'écouteur attend le COMMIT.
- Ablation : sans les conditions sur le statut et l'auteur, 2 tests rougissent.
