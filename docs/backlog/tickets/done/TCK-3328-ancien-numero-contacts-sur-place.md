---
id: TCK-3328
title: "Changer de numéro retire l'ancien des contacts sur place, ou propose de le remplacer"
status: done
phase: P1
family: applicatif
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#88-propertycontact-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-278--ce-que-les-écrans-promettent-dun-numéro-de-téléphone"
tags: [back, front, i18n, contact, radar, rgpd, pistes]
---

## Objectif utilisateur

Une personne qui change de numéro ne laisse pas l'ancien sur ses annonces sans le savoir.

## Contexte

Réf : **P278.06** du fichier de pistes. Critère accordé : V3, réécriture de contacts comprise (V4).

## Décision du porteur

> au changement de numéro, sur les biens nés du radar, les contacts sur place qui portent l'ancien numéro du compte cessent d'être servis aussitôt et portent le nouveau dès qu'il est vérifié ; pour un contact saisi à la main, l'écran propose le remplacement et ne réécrit rien seul ; l'avertissement « il n'est pas affiché sur vos annonces » tient compte des contacts sur place ; tests : numéro changé → ancien absent de `…/contact`, nouveau vérifié → servi, contact saisi à la main intact et proposé, numéro non vérifié servi sur place → l'avertissement ne nie pas son affichage

## Contrat de données

- `property_contacts.former_account_phone`, nul, `suspended` ou `proposed` (migration neuve).
- `GET` et `DELETE /api/me/former-phone-contacts`, `POST /api/me/former-phone-contacts/replace`.
- `GET /api/properties/portfolio-summary` : `unverified_phone_on_site`.

## Contraintes strictes (métier)

- Seuls les biens dont le compte est le titulaire sont concernés : porter puis quitter le numéro d'autrui ne touche pas à
  ses annonces.
- Un numéro non vérifié n'en remplace aucun (422 `property_contact.phone_unverified`).

## Delta à produire

- [x] `FormerAccountPhoneContacts`, appelé par `User::booted()` quel que soit l'écrivain du numéro.
- [x] `PropertyContactNumbers` ne sert plus un contact suspendu ; l'éditeur du bien garde la marque.
- [x] Profil › Coordonnées : les contacts à l'ancien numéro, « Remplacer par … » ou « Garder l'ancien numéro ».
- [x] « Mes biens » : l'avertissement ne nie plus l'affichage d'un numéro servi en contact sur place.

## Critères d'acceptation

- [x] AC1 — Bien du radar, numéro changé → l'ancien absent de `…/contact` ; nouveau vérifié → servi.
- [x] AC2 — Contact saisi à la main → intact, et proposé au remplacement.
- [x] AC3 — Numéro non vérifié servi sur place → l'avertissement le dit.

## Hors périmètre

- Les changements de numéro antérieurs à la migration : l'ancien numéro d'un compte n'est gardé nulle part.
- L'éditeur des contacts d'un bien ne signale pas un contact suspendu.
- `docs/models-spec.md` et `docs/features.md` : à compléter par `/sync-specs`.

## Notes d'implémentation

- La marque est portée par le contact et non déduite : un bien du radar sert dès l'origine un numéro de compte non
  vérifié (TCK-633), que rien ne distinguerait du nouveau.
- La réponse WhatsApp suit le numéro : le contact qui prend le nouveau numéro reçoit la réponse du compte, « non » tant
  qu'il n'en a pas donné.
- Revenir à l'ancien numéro lève la marque.
- Ablations, chacune remise — API : contact suspendu servi → 4 rouges ; nouveau numéro jamais reporté → 2 ; contact saisi
  à la main réécrit d'office → 4 ; biens d'autrui compris → 1 ; marque perdue à l'enregistrement → 1. Front :
  remplacement offert avant vérification → 1 ; avertissement inchangé → 1.
