---
id: TCK-3780
title: "Seuls l'agence et le vendeur annulent une vente signée"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-326--contrat-de-vente-traité-comme-un-bail-de-location"
tags: [back, front, bail, vente, preavis, droits, pistes]
---

## Objectif utilisateur

L'acheteur ne « donne plus son préavis » sur un achat signé ; l'agence ou le vendeur « annule la vente ».

## Contexte

Réf : **P326.06** du fichier de pistes. Règle : [ADR-0151](../../../adr/0151-une-vente-n-est-pas-une-location.md). `LeasePolicy::requestEarlyTermination()` et `giveNotice()` acceptaient tout titulaire du contrat, sans lire son type.

## Décision du porteur

> rompre une vente signée est réservé au personnel de l'agence et au vendeur ; l'acheteur n'a plus ni `request_early_termination` ni `give_notice` sur une vente et sa fiche l'invite à écrire à l'agence ; le geste et son avis se nomment « Annuler la vente » ; tests : acheteur → clés fausses et 403 ; vendeur et agence → accepté ; locataire inchangé ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0151, écrite par la session

## Delta à produire

- [x] `LeasePolicy` : l'acheteur n'a plus ni `request_early_termination`, ni `cancel_early_termination`, ni `give_notice` (403 à l'API).
- [x] Fiche : le geste se nomme « Annuler la vente » ; son dialogue et le bandeau ont leurs textes de vente, sans préavis ni indemnité.
- [x] Fiche de l'acheteur, vente active : « Pour annuler cet achat, écrivez à l'agence », avec « Écrire » à l'agent du contrat quand il y en a un.
- [x] Avis `LeaseEarlyTerminationNotification` : textes propres à une vente (`notifications.sale_cancellation`).
- [x] `estLeLocataireDuBail` reconnaît l'acheteur à `can_sign_as`, puisque `give_notice` ne le dit plus : il garde « Payer », sa quittance et son contrat.

## Critères d'acceptation

- [x] Acheteur → trois clés fausses, 403 à la demande comme à son retrait.
- [x] Vendeur et agent de l'agence → annulation acceptée.
- [x] Locataire d'une location : rien ne change.
- [x] Avis, dialogue et bandeau d'une vente : ni « bail », ni « résiliation ».

## Hors périmètre

- Le badge de statut « Résiliation en cours », la ligne du fil de discussion et le journal d'audit gardent leurs mots, partagés avec la location.
- Le délai minimal, laissé inchangé par la décision.

## Notes d'implémentation

- Suite de la décision : qui ne peut plus demander ne peut plus retirer la demande de l'agence (la policy lie les deux).
- Un agent de l'agence qui serait aussi l'acheteur garde le geste au titre de sa capacité, pas de son achat.
- Textes neufs en `fr` et `en` ; `wo` porte le français tel quel.
- Ablations, une par une : la demande, `give_notice`, l'avis, le repère de l'acheteur, le nom du geste → 1 rouge chacune.
