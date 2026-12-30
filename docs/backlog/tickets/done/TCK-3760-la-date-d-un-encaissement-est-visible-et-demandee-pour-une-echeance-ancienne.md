---
id: TCK-3760
title: "La date d'un encaissement est visible, et demandée quand l'échéance a plus d'un mois"
status: done
phase: P1
family: front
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
tags: [front, bail, encaissement, messagerie, pistes]
---

## Objectif utilisateur

L'agence qui enregistre un loyer reçu il y a des mois ne le range pas, sans le savoir, dans les recettes du jour.

## Contexte

Réf : **P324.05** du fichier de pistes. « Date effective » était vide et facultative ; vide, l'API écrivait la date du jour. La feuille d'encaissement du fil ne proposait aucune date.

## Décision du porteur

> le dialogue d'encaissement et la feuille du fil affichent la date du jour préremplie ; quand l'échéance a plus d'un mois, la date est vide et obligatoire ; l'API garde son défaut ; tests : échéance du mois → date du jour visible ; échéance de plus d'un mois, date vide → le dialogue la réclame, par les deux écrans ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

Inchangé : `POST /api/lease-payments/{id}/mark-paid`, `paid_at` facultatif. Le jour même ne part pas : l'API l'horodate à l'instant.

## Contraintes strictes (métier)

- L'ancienneté se compte depuis la date d'échéance, à la date de Dakar.
- Une seule règle pour les deux écrans (`src/lib/finances/date-d-encaissement.ts`).

## Delta à produire

- [x] `LeasePaymentDialog` : date préremplie, suivie de l'échéance choisie tant qu'elle n'est pas saisie, obligatoire.
- [x] `EncaisserALaMain` : même champ, même règle.

## Critères d'acceptation

- [x] AC1 — Échéance du mois : la date du jour est visible, sur les deux écrans.
- [x] AC2 — Échéance de plus d'un mois, date vide : les deux écrans la réclament et n'envoient rien.
- [x] AC3 — La date saisie part avec le règlement.

## Hors périmètre

- Corriger la date d'un encaissement déjà enregistré : angle 349 du fichier de pistes.
- Une date future reste acceptée, comme avant.

## Notes d'implémentation

- Ablation : la règle d'ancienneté retirée → 3 rouges, un par écran et un sur la règle.
- Une date préremplie puis effacée est réclamée aussi : sinon l'API la remplacerait sans le dire.
