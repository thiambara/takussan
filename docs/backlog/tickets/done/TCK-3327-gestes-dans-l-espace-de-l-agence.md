---
id: TCK-3327
title: "Un geste sur l'objet d'une agence exige l'espace ouvert de cette agence"
status: done
phase: P1
family: securite
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-273--écrire-sans-pouvoir-lire--gestes-plus-larges-que-view"
  adr:
    - "docs/adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md"
tags: [api, autorisation, isolation, biens, invitations, pistes]
---

## Contexte

Réf **P273.05**. La lecture juge l'agence du profil actif ; neuf gestes jugeaient l'agence de l'objet, quel que soit
l'espace ouvert. L'administrateur de A, aussi agent de B, supprimait un bien de A depuis un onglet resté sur B.

## Décision du porteur

> ces gestes exigent l'espace ouvert de l'agence de l'objet, comme `isStaffOf` : dépublier, changer le titulaire et supprimer un bien, relancer et révoquer une invitation, changer un taux de commission, lire en clair le numéro de pièce d'un client, d'un garant ou d'une réservation ; super-admin inchangé ; tests : compte à deux agences, chaque geste 403 sous l'espace B et accepté sous A ; spec : ADR-0031 § 1 et ADR-0070 § 5, amendée par la session

## Critères d'acceptation

- [x] Compte à deux agences : dépublier, supprimer un bien, changer son titulaire, relancer et révoquer une invitation,
  changer un taux de commission, lire en clair la pièce d'un client, d'un garant, le revenu d'une réservation rendent 403
  sous B et passent sous A.
- [x] Super-admin inchangé.
- [x] Un membre de deux agences reste destinataire des avis d'invitation, quel que soit l'espace qu'il a ouvert.

## Notes d'implémentation

- La règle est `BasePolicy::dansLEspaceDe()`. Elle s'ajoute au droit détenu dans l'agence, elle ne le remplace pas.
- Dépublier et publier partagent l'ability `publish` : publier un bien existant exige aussi l'espace. Le lien à partager
  d'une invitation passe par `resend`, donc de même.
- L'espace d'un tiers ne se lit pas : `InvitationRenewalRequests::recipients()` demandait `resend` pour quelqu'un d'autre
  que l'appelant. Il lit maintenant `InvitationPolicy::tientLesGestes()`, le droit sans l'espace.
- `OwnerProfilePolicy::viewSensitive` n'est pas dans la décision : inchangé.
- L'amendement d'ADR-0031 § 1 et d'ADR-0070 § 5 revient à la session : `docs/adr/` est fermé à l'implémenteur.
