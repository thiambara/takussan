---
id: TCK-3764
title: "Un loyer échu avant la signature se relance une fois, sept jours après elle"
status: done
phase: P1
family: full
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
tags: [back, front, bail, relances, notifications, pistes]
---


## Objectif utilisateur

Le locataire qui signe après l'échéance n'est pas dit en retard dès le lendemain.

## Contexte

Réf : **P324.08** du fichier de pistes. Règle : ADR-0152 § 6. Les jalons J+1 et J+7 se comptaient depuis l'échéance, même échue avant la signature.

## Décision du porteur

> pour un loyer échu avant le jour de la signature et non déclaré réglé, pas de relance à un jour ; une seule relance, sept jours après la signature, pour la dernière échéance d'avant la signature, et le dossier d'impayé dit de quoi elle compte ; les plus anciens restent sans relance automatique ; une échéance du jour de la signature ou après ne change pas ; tests : bail signé trois jours après l'échéance → rien le lendemain, une relance à sept jours ; bail de six mois → une seule relance ; bail signé avant l'échéance → inchangé ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0152, écrite par la session

## Contrat de données

Jalon neuf `signed_7`, posé dans `lease_payments.metadata` (`reminder_signed_7_sent_at`) et rendu par `GET /api/lease-payments/{id}/reminders` (`milestone`).

## Contraintes strictes (métier)

- Les jours de retard annoncés restent comptés depuis l'échéance.
- La dernière échéance d'avant la signature, si elle est payée, ne laisse pas sa place à une plus ancienne.

## Delta à produire

- [x] `SendLeasePaymentReminders` : jalons de retard fermés aux échéances d'avant la signature ; `claimAfterSignature()`.
- [x] Dossier d'impayé : « 7 j après la signature du bail ».

## Critères d'acceptation

- [x] AC1 — Bail signé trois jours après l'échéance : rien le lendemain, une relance sept jours après la signature.
- [x] AC2 — Bail de six mois : une seule relance.
- [x] AC3 — Bail signé avant l'échéance, ou le jour même : J+1 et J+7 inchangés.

## Hors périmètre

- Une relance automatique des loyers plus anciens.

## Notes d'implémentation

- La même fenêtre de rattrapage (trois jours) vaut pour ce jalon.
- `LeaseFactory::active()` signe « maintenant » : les tests des relances datent désormais la signature.
- Ablations : l'exclusion des échéances d'avant la signature retirée → 2 rouges ; le jalon `signed_7` retiré → 2 rouges.
