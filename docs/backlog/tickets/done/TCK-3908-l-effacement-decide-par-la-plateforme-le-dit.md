---
id: TCK-3908
title: "L'effacement d'un compte décidé par la plateforme le dit, et sa contestation prévient l'opérateur"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-334--écritures-dapi-qui-reposent-un-état-actif-sans-lire-celui-quelles-remplacent"
tags: [api, front, rgpd, account, notifications, pistes]
---

## Objectif utilisateur

La personne dont Takussan efface le compte lit que Takussan l'a décidé, quand, et comment le contester ; l'opérateur apprend qu'elle conteste.

## Contexte

Réf : **P334.04** du fichier de pistes. La personne recevait « votre demande de suppression », avec le conseil de changer son mot de passe ; le registre des droits inscrivait une demande qu'elle n'avait pas faite ; et sa contestation n'arrivait à personne. L'amendement d'ADR-0044 du 2026-12-26 est déjà écrit.

## Décision du porteur

> la demande d'effacement garde son origine, la personne ou la plateforme, et l'opérateur qui a décidé (colonnes neuves) ; décidée par la plateforme, elle a son courriel et son bandeau propres, qui disent que Takussan l'a décidée, la date, et comment la contester ; elle n'entre pas au registre des droits comme une demande de la personne ; quand la personne la conteste, l'annulation reste possible, l'opérateur qui a décidé est prévenu, et le journal garde l'origine et le motif ; une demande déjà en cours reçoit son origine depuis le journal quand il la dit ; amendement d'ADR-0044 ; tests : effacement par un opérateur → texte distinct et aucune entrée `erasure` / `in_app` ; contestation → 204 et avis à l'opérateur ; demande de la personne → rien ne change ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Une demande de la personne garde son courriel, son bandeau et son entrée au registre.
- Une origine inconnue se lit comme une demande de la personne.
- La reprise du journal ne vise que les demandes en cours.

## Delta à produire

- [x] Migration : `account_deletion_requests.origin` et `decided_by_id`, repris de la dernière ligne `account.deletion.requested` du journal.
- [x] Courriel, SMS et rappel propres à la décision de la plateforme ; bandeau et section du profil de même.
- [x] `GET /api/auth/me/deletion-request` rend `origin`.
- [x] Aucune entrée au registre des droits pour une décision de la plateforme.
- [x] Avis `account.deletion_contested` à l'opérateur qui a décidé ; il ouvre la fiche du compte dans la console (cible `platform_user`).
- [x] Le journal de l'annulation garde `origin`, `reason` et `decided_by_id`.

## Critères d'acceptation

- [x] AC1 — Effacement par un opérateur → texte distinct et aucune entrée au registre.
- [x] AC2 — Contestation → 204, avis au seul opérateur qui a décidé, journal complet.
- [x] AC3 — Demande de la personne → mêmes textes, même registre, même journal.
- [x] AC4 — Migration : opérateur, personne, demande réécrite par la personne, sans journal, déjà exécutée.

## Hors périmètre

- L'avis aux administrateurs des agences (`agency.member_deletion_requested`) dit encore « a demandé l'effacement de son compte » d'un effacement décidé par la plateforme.
- L'entrée au registre déjà ouverte pour un effacement d'opérateur en cours n'est pas retirée par la migration.

## Notes d'implémentation

- Un opérateur retiré depuis ne reçoit pas l'avis, qui nomme la personne : le journal garde la contestation.
- Le rappel à J-7 change aussi : « si vous changez d'avis » ne s'adresse pas à qui n'a rien demandé.
- Deux recensements arrêtent un code ou une cible neufs : `NotificationFamilyTableTest` (`TARGETS`) et `FormeDesDatesDeNotificationTest` (tout paramètre daté a son émetteur éprouvé).
- Ablations : sans l'avis, 1 rouge ; registre comme avant, 2 rouges ; courriel comme avant, 1 rouge.
