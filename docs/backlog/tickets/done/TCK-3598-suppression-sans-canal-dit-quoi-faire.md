---
id: TCK-3598
title: "La suppression d'un compte sans adresse ni numéro vérifié dit quoi faire, au lieu de promettre un code"
status: done
phase: P2
family: parity
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [auth, account-deletion, facebook, pistes]
---

## Objectif utilisateur

Une personne entrée par Facebook sans adresse, et sans numéro vérifié, demande la suppression de son compte : on lui dit d'ajouter d'abord une adresse ou un numéro, avec le chemin, au lieu d'annoncer un code que personne n'envoie.

## Contexte

Réf : **P296.04** du fichier de pistes. Un compte sans mot de passe utilisable prouve la demande par un code (TCK-272). Sans adresse ni numéro vérifié, `sendStepUpCode` rendait 202 et rien ne partait.

## Décision du porteur

> sans adresse ni numéro vérifié pour recevoir le code, 422 avec un code propre, que l'écran traduit par « Ajoutez d'abord une adresse ou un numéro » avec le chemin du profil ; aucune notification ; tests : compte sans canal → ce refus, compte avec canal → inchangé ; texte français en `wo`

## Contrat de données

- `POST /api/auth/me/deletion-request/step-up` : 422 `account_deletion.no_channel` quand le compte n'a ni adresse, ni numéro vérifié. Le reste est inchangé (202).

## Contraintes strictes (métier)

- Le refus précède la création du code et la pose du délai de renvoi : l'adresse une fois ajoutée, le code part tout de suite.
- Aucune notification.

## Delta à produire

- [x] `DeletionStepUpService::peutRecevoirUnCode`, jugé par `AccountDeletionController::sendStepUpCode`.
- [x] Texte `errors.account_deletion.no_channel` (`fr`, `en`, français en `wo`).
- [x] `AccountDeletionDialog` : le code devient la phrase du porteur et un lien vers `/app/profile/contact`.

## Critères d'acceptation

- [x] AC1 — Compte sans adresse, sans numéro ou avec un numéro non vérifié → 422, aucune notification ni SMS.
- [x] AC2 — Compte avec adresse, ou numéro vérifié seul → 202, code envoyé.
- [x] AC3 — L'écran montre la phrase et le lien ; un autre refus n'offre pas ce lien.

## Hors périmètre

- Le premier ajout d'une adresse ou d'un numéro : l'écran du profil le permet déjà.

## Notes d'implémentation

- Le 422 distingue ce compte des autres, alors que la route répondait toujours 202 : elle est authentifiée, et le profil montre déjà au porteur du jeton qu'il n'y a ni adresse ni numéro.
- Ablation : retirer le `abort_code_unless` rend les 2 cas sans canal rouges ; au front, ignorer le code rend le cas du chemin rouge.
