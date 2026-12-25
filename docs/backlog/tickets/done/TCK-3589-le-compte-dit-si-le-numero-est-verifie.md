---
id: TCK-3589
title: "À la reprise d'un assistant d'invité, le compte dit si le numéro est vérifié, pas le brouillon"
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
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#37-serviceproviderprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-305--linvité-qui-accepte-puis-quitte-son-assistant-dentrée-avant-la-fin"
tags: [web, onboarding, phone, pistes]
---

## Objectif utilisateur

Un invité qui a vérifié son numéro ailleurs reprend l'assistant à l'écran 2 ; celui qui a changé de numéro repasse par la vérification.

## Contexte

Réf : **P305.04** du fichier de pistes. Le brouillon gardait `verified` et l'emportait sur le compte (`mergeDraft`) : l'écran 1 restait fermé sur « Ce numéro est déjà vérifié », ou l'écran 2 s'ouvrait à tort.

## Hypothèses (mode sans humain)

- Le numéro vérifié du compte l'emporte aussi sur le numéro saisi dans le brouillon (classement du mesureur).

## Delta à produire

- [x] `invite/numero-du-compte.ts` : l'état d'ouverture et la relecture du brouillon, communs aux trois assistants.
- [x] `EtapeDuNumero` : `phone.already_verified`, à l'envoi comme à la vérification, vaut une vérification faite.
- [x] Les trois assistants relisent l'utilisateur après une vérification réussie.
- [x] Tests des trois assistants et de l'étape du numéro.

## Critères d'acceptation

- [x] Compte vérifié, brouillon « non vérifié » : l'écran 2 s'ouvre avec le numéro du compte.
- [x] Compte non vérifié, brouillon « vérifié » : l'écran 1 s'ouvre.
- [x] 422 `phone.already_verified` : l'étape est passée, sans erreur affichée.

## Hors périmètre

- L'API : elle refuse déjà un code pour un numéro vérifié.

## Notes d'implémentation

- Ablation : `verified` repris du brouillon et le code `phone.already_verified` ignoré → 7 tests rouges ; remis, verts.
- `phone.already_verified` ne peut venir que du numéro du compte : un autre numéro que le numéro vérifié est refusé plus tôt, par la preuve demandée sur l'ancien.
