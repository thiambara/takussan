---
id: TCK-3348
title: "Un rappel reçu ne se répète pas quand un autre destinataire échoue"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3346]
blocks: []
spec_refs:
  models:
    - "docs/models-spec.md#50-tenantonboardingchecklist-"
    - "docs/models-spec.md#42-kycdossier-"
    - "docs/models-spec.md#22-document-"
  adr:
    - "docs/adr/0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [api, kyc, onboarding, documents, notifications, planification, pistes]
---

## Objectif utilisateur

Un locataire ou un administrateur reçoit un rappel une seule fois par jalon, et une vérification échue tombe le jour dit, même quand l'envoi à quelqu'un d'autre échoue.

## Contexte

Réf : **P282.06** du fichier de pistes. La marque ne se posait qu'après tous les envois : si le second levait, le premier destinataire était resservi à chaque passage, toutes les heures pour l'état des lieux. Le rappel bloqué d'une agence laissait aussi son badge à une autre dont la vérification était échue. Critère accordé : V7.

## Décision du porteur (déléguée)

> un rappel par jalon, jamais répété à qui l'a reçu : dans `RemindTenantOnboarding` et `KycExpiryService::remind()`, chaque destinataire est servi à part, un envoi qui lève est signalé par `report()` avec l'identifiant de la liste ou du dossier, et la marque se pose dès qu'au moins un envoi a abouti ; si aucun n'aboutit, elle reste libre et le passage suivant réessaie ; `KycExpiryService::run()` traite toutes les échéances avant les rappels ; chaque liste, dossier et document (`DocumentExpiryReminder`) est isolé des suivants, et la commande sort en échec à la fin s'il y a eu un échec ; garde : second destinataire en échec → un seul avis au premier après deux passages, et le dossier échu d'une autre agence expire ; reste : le renvoi au seul destinataire en échec, par une marque par destinataire

## Reste à faire

> le renvoi au seul destinataire en échec, par une marque par destinataire

## Hypothèses (mode sans humain)

- « Aucun envoi n'aboutit » comprend la liste sans destinataire joignable : elle reste libre, comme le dossier d'agence depuis TCK-2073. Avant, elle était marquée rappelée.
- Un envoi à un compte bloqué ne lève pas, mais n'aboutit pas : il ne pose pas la marque.

## Delta à produire

- [x] `RemindTenantOnboarding` : destinataires et listes isolés, marque au premier envoi abouti, sortie en échec.
- [x] `KycExpiryService` : échéances d'abord, puis rappels ; dossiers et administrateurs isolés ; `run()` rend aussi `failed`.
- [x] `DocumentExpiryReminder` : documents isolés ; `run()` rend aussi `failed`.
- [x] `ExpireKycDossiers`, `RemindExpiringDocuments` : sortie en échec s'il y a eu un échec.
- [x] Tests : `TenantOnboardingChecklistTest`, `KycDossierExpiryTest`, `RappelExpirationDocumentTest`.

## Critères d'acceptation

- [x] AC1 — État des lieux, agent en échec : après deux passages, le locataire a un seul rappel, le locataire de la liste suivante aussi ; l'échec est rapporté avec l'identifiant de la liste, et la commande échoue.
- [x] AC2 — Aucun envoi abouti (tous en échec, ou locataire bloqué et agent en échec) : pas de marque, et le passage suivant réessaie.
- [x] AC3 — Dossier d'agence, second administrateur en échec : un seul avis au premier après deux passages, et le dossier échu d'une autre agence expire.
- [x] AC4 — Les échéances passent avant les rappels ; une échéance qui échoue n'arrête pas les autres.
- [x] AC5 — Document en échec : le suivant est rappelé, le premier reste sans marque, et la commande échoue.

## Hors périmètre

- « Prévenir l'agence » à la main (`remindManually`).
- La notification déjà écrite dans la cloche quand l'envoi qui la suit échoue (`NotificationService::send()`).

## Notes d'implémentation

- Rouge avant correctif : neuf tests, tous parce que la panne sortait de la boucle (ou que `failed` manquait).
- Ablations, huit retraits, chacun rouge : destinataire, compte non joignable et liste côté état des lieux ; administrateur, dossier relancé, échéance et ordre des échéances côté agence ; document.
- `KycExpiryService::run()` juge « échu » contre un seul `now()` : un dossier ne peut pas tomber entre les deux requêtes. Un dossier dont l'expiration a échoué n'est pas relancé au même passage.
- Limite acceptée par la décision : celui dont l'envoi a levé n'est pas relancé pour ce jalon. Son échec est rapporté.
- Quand aucun envoi n'aboutit, la notification déjà écrite dans la cloche par `NotificationService::send()` reste, et une autre s'ajoute au passage suivant, comme avant.
