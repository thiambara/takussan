---
id: TCK-3207
title: "Une invitation sans agence ne s'ouvre qu'à la plateforme et à son émetteur"
status: done
phase: P1
family: security
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
  models:
    - "docs/models-spec.md#48-invitation-"
  adr:
    - "docs/adr/0138-qui-peut-lire-s-ecrit-une-fois-pour-la-liste-et-la-fiche.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-257--qui-peut-lire-et-gestes-de-la-fiche"
tags: [api, invitations, autorisation, isolation, tests, pistes]
---

## Objectif utilisateur

L'adresse d'une personne invitée par la plateforme n'est pas lisible par les agences.

## Contexte

Réf : **P257.10** du fichier de pistes.

Tout administrateur d'agence ouvrait en fiche une invitation sans agence, que sa liste ne rendait pas.

## Décision du porteur

> la fiche d'une invitation sans agence ne s'ouvre qu'à la plateforme et à son émetteur ; biens, demandes de contact et invitations entrent au test de parité liste et fiche ; l'écart voulu des bailleurs y est déclaré avec son motif ; `InvitationPolicyTest` suit la règle neuve

## Contraintes strictes (métier)

- La liste et la fiche rendent le même ensemble, dans les deux sens.

## Delta à produire

- [x] `InvitationPolicy::view` : sans agence, l'émetteur seul (la plateforme passe par `Gate::before`, dans la console).
- [x] La liste d'un administrateur rend aussi l'invitation sans agence qu'il a émise, que sa fiche lui ouvre.
- [x] `ListeEtFicheParityTest` : biens, demandes de contact, invitations ; écart des bailleurs déclaré.
- [x] `InvitationPolicyTest` suit la règle neuve.

## Critères d'acceptation

- [x] AC1 — L'invitation d'un super-admin rend 403 à tout compte d'agence, 200 à son émetteur.
- [x] AC2 — Liste et fiche coïncident pour neuf acteurs, sur les biens, les demandes de contact et les invitations.
- [x] AC3 — L'agent liste les bailleurs de son agence sans ouvrir leur fiche ; pour tout autre lecteur, liste et fiche coïncident.

## Notes d'implémentation

- Les biens et les demandes de contact ne montraient aucun écart : le test ne fait que les garder.
- La liste des biens tait les archivés, que la fiche ouvre : la parité se joue avec `include_archived=1`.
- Cinq ablations, au moins un rouge chacune : liste sans les invitations de l'émetteur, ancienne ouverture aux administrateurs,
  biens sans la branche du personnel, demandes sans la borne du destinataire parti, fiche du bailleur ouverte à l'agent.
