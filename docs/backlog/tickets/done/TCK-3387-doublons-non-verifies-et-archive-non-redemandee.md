---
id: TCK-3387
title: "Radar dit les doublons non vérifiés ; « Tout télécharger » ne refait pas une archive qu'il n'a pas pu relire"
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
    - "docs/features.md#212-radar--acquisition-dannonces"
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-285--écritures-dont-le-corps-dépend-dune-lecture-en-échec"
tags: [front, radar, paiements, resilience, pistes]
---

## Objectif utilisateur

L'opérateur du Radar sait qu'il a validé une annonce sans contrôle de doublon ; le locataire garde l'archive déjà prête.

## Contexte

Réf : **P285.07**. Deux gestes relisent un état avant d'écrire et taisaient l'échec de cette relecture.

## Décision du porteur (déléguée)

> avertir sans bloquer : quand la relecture des rapprochements échoue, la validation part comme aujourd'hui, puis un message neutre, qui survit à l'ouverture de la fiche suivante, dit que les doublons de l'annonce n° {id} n'ont pas pu être vérifiés et mène à cette annonce ; rien de neuf si la relecture réussit ou si la validation est refusée ; pour les quittances, une relecture en échec ne demande aucune préparation et affiche l'erreur existante (`errors.demande`)

## Contrat de données

Aucun changement d'API. `POST /api/me/document-vault/archives` efface l'archive prête et la refait : c'est pourquoi il ne
part pas à l'aveugle.

## Contraintes strictes (métier)

- La validation du Radar n'est jamais retenue par une relecture en panne.

## Delta à produire

- [x] Radar : un avis neutre après la validation, avec un lien vers l'annonce validée.
- [x] Quittances : relecture en échec, aucune demande, et l'erreur existante (`errors.demande`).

## Critères d'acceptation

- [x] AC1 — Rapprochements en 500 : la validation part, la fiche suivante s'ouvre, l'avis nomme l'annonce et y mène.
- [x] AC2 — Rapprochements relus, ou validation refusée : aucun avis.
- [x] AC3 — Archive trop grosse, préparations en 500 : aucun `POST`, l'erreur se dit ; relues vides : un `POST`.

## Hors périmètre

- Un texte wolof : la clé neuve porte le texte français (wolof en pause).

## Notes d'implémentation

- L'avis est un toast de 10 s : un message de la fiche disparaîtrait avec elle.
- Ablation : avis inconditionnel, 1 rouge ; avis avant l'envoi, 1 rouge ; sans l'avis ou sans le contrôle des quittances,
  1 rouge chacun.
- Deux doublures étaient incomplètes : `refetch()` sans `isSuccess` (TCK-2916), fiche Radar sans `ToastProvider`.
