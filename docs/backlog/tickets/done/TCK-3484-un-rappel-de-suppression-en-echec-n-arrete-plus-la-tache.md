---
id: TCK-3484
title: "Un rappel de suppression de compte en échec n'empêche plus d'exécuter les suppressions échues"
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
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#56-accountdeletionrequest-"
  adr:
    - "docs/adr/0147-une-fenetre-de-maintenance-ne-fait-perdre-ni-delai-ni-argent.md"
    - "docs/adr/0044-donnees-personnelles-chiffrement-journal-d-agence-registre-des-droits.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [back, comptes, rgpd, planificateur, pistes]
---

## Objectif utilisateur

Un compte dont le délai est passé est effacé à l'heure, même quand l'avis d'une autre personne ne part pas.

## Contexte

Réf : **P282.05** du fichier de pistes, `validé`. Critère accordé : V3 (le correctif fait exécuter des effacements de comptes). Prolonge TCK-741, qui a isolé les suppressions entre elles, aux rappels qui les précèdent.

## Décision du porteur

> un rappel en échec se traite comme une suppression en échec : signalé sans donnée personnelle, compté, boucle poursuivie, commande en échec à la fin ; les suppressions échues s'exécutent au même passage ; le rappel manqué repart au passage suivant ; test : rappel qui lève → la demande échue d'un autre compte est exécutée, et la sienne ne l'est pas avant son terme ; livré avec P294.02

## Delta à produire

- [x] `ExecuteScheduledAccountDeletions` : l'échec d'un rappel est journalisé (`SafeExceptionContext`), compté, et la boucle continue.
- [x] Test : un cas dans `AccountDeletionScheduledTest`.

## Critères d'acceptation

- [x] AC1 — Un rappel lève : l'autre rappel part, la demande échue est exécutée au même passage, la commande sort en échec avec `failures=1`.
- [x] AC2 — Le journal porte l'identifiant de la demande et la classe de l'exception, jamais son message.
- [x] AC3 — La demande dont le rappel a échoué n'est pas exécutée avant son terme, et son rappel repart au passage suivant.

## Notes d'implémentation

- Ablation : `throw` rendu, 1 rouge. Retirer la remise à nul de `reminder_sent_at` reste vert : la file de test est synchrone, et `AccountDeletionReminderNotification::failed()` la remet à nul elle aussi. Cette ligne sert à l'échec qui survient avant la mise en file ; elle existait déjà.
