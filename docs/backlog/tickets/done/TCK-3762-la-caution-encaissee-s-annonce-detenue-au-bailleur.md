---
id: TCK-3762
title: "La caution encaissée s'annonce détenue au bailleur, et ne compte pas dans son résumé du lundi"
status: done
phase: P1
family: back
estimate: S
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-324--bail-enregistré-ou-signé-après-son-début-vu-par-ce-qui-lit-ses-loyers-échus"
tags: [back, bail, caution, notifications, bailleur, pistes]
---

## Objectif utilisateur

Le bailleur dont le locataire verse la caution n'attend pas un loyer qui ne viendra pas.

## Contexte

Réf : **P324.07** du fichier de pistes. L'encaissement à la main et le paiement en ligne envoyaient « Loyer reçu » pour toute échéance ; le résumé du lundi comptait la caution, encaissée comme en retard. ADR-0057 la dit détenue, ADR-0132 § 6 ne met au résumé que des loyers.

## Décision du porteur

> une caution encaissée envoie au bailleur un avis « Caution reçue », qui la dit détenue et non reversée, sur les deux voies de paiement ; son résumé du lundi ne compte que les types de `CollectedPayments::LEASE_INCOME_TYPES`, pour l'encaissé comme pour le retard ; tests : caution réglée par chaque voie → aucun « Loyer reçu », résumé inchangé ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

Code de notification neuf : `lease_payment.deposit_received_landlord` (mêmes paramètres et même interrupteur que `received_landlord`).

## Contraintes strictes (métier)

- Un seul endroit choisit le code, lu par les deux voies (`NotificationCode::encaissementDuBailleur`).

## Delta à produire

- [x] Avis « Caution reçue » sur les deux voies de paiement.
- [x] `ResumeDuLundi::contenu()` borné à `CollectedPayments::LEASE_INCOME_TYPES`, encaissé et retard.

## Critères d'acceptation

- [x] AC1 — Caution réglée à la main, puis en ligne : « Caution reçue », aucun « Loyer reçu ».
- [x] AC2 — Caution payée et caution en retard : le résumé ne change pas.

## Hors périmètre

- L'avis du locataire (« Paiement enregistré ») ne dit pas « loyer » : inchangé.

## Notes d'implémentation

- Ablations : le filtre des types retiré du résumé → 1 rouge ; le choix du code retiré → 1 rouge.
