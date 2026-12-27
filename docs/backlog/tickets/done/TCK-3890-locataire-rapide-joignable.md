---
id: TCK-3890
title: "Le locataire créé depuis le bail a un téléphone ou un e-mail"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#7-customer"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-332--deux-écrans-qui-créent-le-même-objet-dont-lun-envoie-un-corps-plus-court"
tags: [front, leases, crm, pistes]
---

## Objectif utilisateur

Une fiche née du bail peut recevoir l'invitation que l'écran annonce.

## Contexte

Réf : **P332.04** du fichier de pistes. La création rapide n'exigeait que prénom et nom. L'invitation d'une fiche sans contact est ensuite refusée (`customer.invite_no_contact`).

## Décision du porteur

> la création rapide du locataire, dans le bail, exige un téléphone ou un e-mail comme la fiche complète : un champ e-mail s'ajoute à côté du téléphone, et sans l'un ni l'autre rien ne part et le message déjà écrit `customer.emailOrPhone` s'affiche au champ ; l'API ne change pas, et une fiche existante sans contact reste choisissable ; tests : les mêmes valeurs soumises aux deux formulaires donnent le même verdict, téléphone seul puis e-mail seul → créé ; le cas `phone: null` du test de TCK-2643 est réécrit avec un e-mail ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] Un champ e-mail à côté du téléphone ; la saisie est jugée par `customerFormSchema`, celui de la fiche complète.
- [x] Le cas `phone: null` du test de TCK-2643 porte un e-mail.

## Critères d'acceptation

- [x] AC1 — Ni téléphone ni e-mail : rien ne part, et `customer.emailOrPhone` se lit au champ.
- [x] AC2 — Téléphone seul, ou e-mail seul : la fiche est créée.
- [x] AC3 — Les mêmes valeurs ont le même verdict dans les deux formulaires.

## Hors périmètre

- L'API, inchangée.
- Une fiche existante sans contact reste choisissable.

## Notes d'implémentation

- Aucune clé de texte neuve : les champs reprennent celles du garant (`lease.guarantor`) ; `crm` n'est pas servi à la section des baux.
