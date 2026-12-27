---
id: TCK-3696
title: "Retirer `DELETE /api/media/{media}` : une pièce ne se retire que par la route de son objet"
status: done
phase: P2
family: technique
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#spatielaravel-medialibrary"
  adr:
    - "docs/adr/0042-preuve-de-consentement-a-la-signature-du-bail.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-310--un-même-geste-servi-par-deux-routes"
tags: [back, medias, preuves, pistes]
---

## Objectif utilisateur

L'agence et ses clients gardent les pièces d'un dossier d'argent : justificatif de restitution de caution, facture d'un prestataire payée, relevé bancaire, RIB.

## Contexte

Réf : **P310.06** du fichier de pistes. La route générique effaçait tout média hors de deux preuves verrouillées. Aucun écran ne l'appelle.

## Décision du porteur

> la route `DELETE /api/media/{m}` est retirée, sans appelant ; les routes propres (photos d'un bien, d'un état des lieux) gardent leurs gestes ; tests : la route n'existe plus, les routes propres passent ; spec : ADR-0042, amendée par la session

## Delta à produire

- [x] Retirer la route, `MediaController::destroy`, le verrou `isLockedEvidence` et le code `media.evidence_locked`, sans autre lecteur.
- [x] `RoutesEnDoubleRetireesTest` : la ligne du retrait, et les deux routes propres parmi celles qui restent.
- [x] Retirer les tests de la route ; la règle de `MediaPolicy`, que `sign` lit encore, passe dans `MediaPolicyTest`.

## Critères d'acceptation

- [x] AC1 — Aucune route ne sert `DELETE /api/media/{media}`.
- [x] AC2 — Retirer une photo d'un bien ou d'un état des lieux en brouillon marche comme avant.

## Hors périmètre

- `POST /api/media`, qui garde son appelant (logo d'agence).

## Notes d'implémentation

- `MediaPolicy::delete` reste : `sign` lui délègue le droit du titulaire sur son RIB. Son nom ne désigne plus une suppression.
- Le recensement était rouge tant que la route était servie ; c'est son ablation.
- `docs/models-spec.md` dit le RIB « supprimé par le titulaire seul » : il ne part plus qu'en changeant ou en retirant la destination. À reporter par `/sync-specs`.
