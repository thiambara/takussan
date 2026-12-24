---
id: TCK-3494
title: "Un avis dont l'envoi échoue avant la file rend sa marque : escalade d'urgence, reversement échu, facture en retard, résumé du lundi"
status: done
phase: P1
family: back
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3230, TCK-3346, TCK-3492]
blocks: []
spec_refs:
  features: []
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [api, notifications, reversements, maintenance, planification, pistes]
---

## Objectif utilisateur

Un administrateur, un émetteur de reversement, un client ou un bailleur reçoit son avis même si la file a été injoignable au premier essai, et ne le reçoit qu'une fois.

## Contexte

Réf : **P282.07** du fichier de pistes. La marque (`escalated_at`, `due_reminded_at`, `approval_reminded_user_ids`, `last_reminder_sent_at` et son compteur, la ligne `owner_weekly_digests`) s'écrivait avant l'envoi et restait quand l'envoi levait : l'avis était perdu, et le balayage s'arrêtait là. Critère accordé : V7 (avis perdu ou avis possiblement doublé).

## Décision du porteur

> chaque élément est isolé, et la marque se rend quand l'envoi lève avant la file, comme `payouts:send-owner-statements` depuis TCK-3230 : escalade d'urgence, reversement échu, facture en retard (compteur et activité compris) ; résumé du lundi : la marque ne se rend pas si l'envoi WhatsApp a pu partir ; tests, par tâche : envoi en échec puis réparé → l'avis part au passage suivant, une seule fois ; résumé dont WhatsApp a pu partir → aucun second envoi

## Hypothèses (mode sans humain)

- Plusieurs destinataires pour un même avis (escalade, reversement échu) : la marque se rend seulement si aucun avis n'est parti. Un seul parti la garde, sinon ses destinataires le recevraient deux fois. Le rappel d'approbation, marqué par personne, se rend par personne.
- La trace `invoice_reminder_sent` s'écrit après l'envoi réussi ; sans destinataire (`audit_only`), elle reste dans la transaction, comme avant.
- Le statut `overdue` posé par la relance se rend avec elle, si personne ne l'a changé entre-temps.
- « Au passage suivant » vaut, pour le résumé du lundi, pour une relance de la commande dans la même semaine : la tâche est hebdomadaire, et la semaine d'après porte une autre période.

## Delta à produire

- `EscalateUrgentMaintenanceJob`, `RemindDuePayouts`, `SendOverdueRemindersJob` avec `OverdueReminderService`, `OwnersWeeklyDigest` avec `ResumeDuLundi` : chaque élément par `EchecsIsoles`, la marque rendue sur la ligne relue sous verrou, la tâche ou la commande en échec à la fin.
- `ResumeDuLundi` : la réservation reste dès qu'un gabarit a pu partir, y compris quand le pilote lève ou que l'écriture du relais échoue.
- `BalayagesPlanifiesIsolesTest` : cinq exceptions de moins (63).

## Critères d'acceptation

- [x] Par tâche : envoi en échec puis réparé, l'avis part au passage suivant, une seule fois, et les autres éléments sont partis au premier.
- [x] La facture non relancée garde sa date, son compteur, son statut, et n'a aucune trace de relance.
- [x] Un résumé que WhatsApp a pu porter ne se renvoie pas, ni par WhatsApp ni par courriel.

## Hors périmètre

- `NotificationService::send` écrit la ligne de la cloche avant de mettre l'avis en file : après un échec, la relance en écrit une seconde. Même limite que `payouts:send-owner-statements` depuis TCK-3230.

## Notes d'implémentation

- `queue.after_commit` est vrai partout : envelopper l'envoi dans la transaction de la marque ne l'annulerait pas, l'exception de la file sort après le commit. D'où la marque rendue par une seconde transaction.
- Ablations, quatre à la fois, un rouge chacune : marque d'escalade non rendue, marque d'approbation non rendue, réclamation de facture non rendue, « a pu partir » non posé avant le pilote.
