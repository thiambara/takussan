---
id: TCK-3743
title: "Le fil n'attend plus une signature contestée ni un loyer annulé"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  adr:
    - "docs/adr/0128-le-fil-est-l-interface-des-objets.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-321--gestes-que-seul-un-événement-du-fil-annonce"
tags: [back, front, messaging, inventory, leases, pistes]
---

## Objectif utilisateur

Le fil du bail ne dit plus « À vous » pour un état des lieux contesté ou une échéance qui n'est plus due.

## Contexte

Réf : **P321.02** du fichier de pistes. Un geste attendu ne s'éteint que par un événement postérieur du même objet, et aucun n'était écrit après une contestation, ni après l'annulation d'une échéance.

## Décision du porteur (déléguée)

> deux événements de clôture dans le fil du bail, sans geste attendu : `inventory.disputed`, écrit par la contestation avec le seul `type`, éteint `inventory.awaiting_signature` et `inventory.signed_by_party`, texte « L’état des lieux a été contesté. », sans le motif ni l'auteur ; `lease_payment.cancelled`, écrit quand la sortie du bail (`cancelAfterExit`, caution comprise) ou son renouvellement (`handOver`) annule une échéance, seulement si le fil l'avait déjà annoncée par `due_soon`, `overdue` ou `reminded`, éteint ces trois codes, texte « L’échéance du {date} a été annulée : elle n’est plus à payer. » ; ni cloche, ni e-mail ; la règle de lecture de `NonLus` ne change pas ; tests : contesté avant signature et après une première signature → plus personne n'est attendu ; échéance annoncée puis annulée par résiliation et par renouvellement → le locataire n'est plus « À vous » ; échéance jamais annoncée → aucune ligne ; textes en `fr` et `en`, texte français en `wo` ; reste : les fils déjà bloqués avant ce correctif, la commande de reprise des baux déjà sortis (`repairAfterExit`), et la garde qui énumère les statuts où un geste attendu est refusé

## Reste à faire

> les fils déjà bloqués avant ce correctif, la commande de reprise des baux déjà sortis (`repairAfterExit`), et la garde qui énumère les statuts où un geste attendu est refusé

## Contrat de données

- Deux codes au catalogue fermé du fil : `inventory.disputed` (`type`) et `lease_payment.cancelled` (`due_date`).
- Aucune route ni colonne neuve.

## Contraintes strictes (métier)

- Ni cloche ni e-mail : ces lignes ne sont que dans le fil.
- Ni motif, ni auteur, ni montant dans `data`.
- La règle de lecture de `NonLus` ne change pas.
- Une échéance jamais annoncée dans le fil n'y écrit rien.

## Delta à produire

- [x] `CodesDuFil` : les deux codes et ce qu'ils éteignent.
- [x] `FilDeLObjet::clorePourLesEcheances()`, appelée par `cancelAfterExit` (caution comprise) et `handOver`.
- [x] `InventoryService::dispute()` écrit `inventory.disputed`.
- [x] Textes `fr`, `en` ; `wo` porte le texte français.
- [x] Tests : `CloturesDesObjetsTest`, `useTexteMessageSysteme.tck-2967`.

## Critères d'acceptation

- [x] AC1 — contesté avant toute signature, puis après celle du locataire : personne n'est attendu.
- [x] AC2 — échéance et caution annoncées, puis annulées par la résiliation : le locataire n'est plus « À vous » ; l'échéance jamais annoncée n'écrit rien.
- [x] AC3 — même règle au renouvellement, avant `lease.renewed`.

## Hors périmètre

- Ce que liste « Reste à faire ».

## Notes d'implémentation

- Le catalogue garde ce qui est attendu par `eteint` : l'événement se cherche parmi les codes qu'il éteint, sans seconde liste.
- Ablation : sans `eteint` sur `inventory.disputed`, les 2 cas de contestation rougissent ; une ligne écrite pour chaque échéance annulée, annoncée ou non, en fait rougir 2 autres.
