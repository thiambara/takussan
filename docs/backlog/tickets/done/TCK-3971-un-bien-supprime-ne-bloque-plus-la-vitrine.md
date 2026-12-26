---
id: TCK-3971
title: "Un bien supprimé resté dans la vitrine n'empêche plus d'en ajouter ni de réordonner"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#2-agency"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-343--valeurs-inchangées-que-lenregistrement-rejuge"
tags: [back, agence, vitrine, pistes]
---

## Objectif utilisateur

L'administrateur complète la vitrine de son agence même si l'un des biens choisis a été supprimé.

## Contexte

Réf : **P343.06** du fichier de pistes. La sélection part en entier dès qu'elle change, et la règle refusait un bien supprimé. La spec écrit qu'un bien sélectionné qui n'est plus en ligne est signalé, accepté par l'API et sauté par la lecture publique.

## Delta à produire

- API : `AgencyUpdateRequest` admet un bien supprimé de l'agence s'il est déjà dans la sélection enregistrée.

## Critères d'acceptation

- [x] Bien choisi puis supprimé : ajouter un bien, ou réordonner → 200, il reste dans la sélection.
- [x] Retiré de la sélection, il ne revient plus (422).
- [x] Bien supprimé jamais choisi, ou bien d'une autre agence, même déjà sélectionné → 422.

## Hors périmètre

- Écarter le bien supprimé sans le dire (option de la piste, que la spec ne prévoit pas).
- La phrase de l'écran, la même pour un bien dépublié et un bien supprimé.

## Notes d'implémentation

- Règle d'avant : le premier test rougit (422 dès l'ajout) ; celui du bien passé à une autre agence est un témoin.
