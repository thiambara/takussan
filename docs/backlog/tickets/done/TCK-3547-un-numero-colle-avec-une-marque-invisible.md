---
id: TCK-3547
title: "Un numéro collé avec une marque invisible est lu comme celui qui s'affiche"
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
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-301--texte-reçu-avec-un-octet-nul-un-caractère-invisible-ou-de-lutf-8-invalide"
tags: [api, front, phone, bug, pistes]
---

## Objectif utilisateur

La personne qui colle un numéro copié d'une fiche de contact l'enregistre tel qu'elle le voit.

## Contexte

Réf : **P301.01** du fichier de pistes (A1). Un numéro copié peut porter des marques de sens d'écriture (U+202A…), une largeur nulle ou des tirets insécables. L'API le refusait en 422 ; `PhoneInput` faisait d'un numéro français un faux numéro sénégalais (`+22133612345678`). `TelephoneSaisi` (TCK-590, TCK-2025) promet de retirer les séparateurs de saisie, et `composerTelephone` d'honorer un « + » en tête.

## Hypothèses (mode sans humain)

- Le pont ne devine toujours pas l'indicatif : `InvitationsDuPont::normaliser()` retire ces seuls caractères, sans passer par le normaliseur commun.

## Delta à produire

- [x] `TelephoneSaisi::sansMarques()` : `\p{Cf}` retirés, `\p{Pd}` ramenés au tiret ; employée par `normaliser()` et par le pont.
- [x] `sansMarquesInvisibles()` dans `lib/phone.ts`, en tête de `composerTelephone()` et de `normalizePhoneInput()`, et sur la frappe de `PhoneInput`.

## Critères d'acceptation

- [x] Les formes mesurées rendent le même E.164 des deux côtés.
- [x] Demande de contact publique avec un numéro marqué : 201, E.164 en base.
- [x] Un numéro étranger collé passe en international dans `PhoneInput`, sans « +221 » affiché devant.
- [x] Au pont, un numéro national marqué reste refusé.

## Hors périmètre

Les champs dont la requête n'appelle aucun normaliseur (garants, par exemple) gardent leur règle actuelle.

## Notes d'implémentation

- `PhoneInput` juge « international » sur la frappe brute, pas sur la valeur composée : sans nettoyer la frappe aussi, la valeur était juste et l'écran affichait encore « +221 » devant le numéro français.
- Ablations : `sansMarques()` neutralisée, 8 rouges sur 35 et le cas HTTP rouge ; `sansMarquesInvisibles()` neutralisée, 9 rouges sur 51.
