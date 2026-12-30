---
id: TCK-3344
title: "Une relance de loyer qui échoue ne coûte ni le récapitulatif des agents, ni les relances suivantes"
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
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  adr:
    - "docs/adr/0051-lien-porteur-de-paiement-et-journal-des-webhooks.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [api, payments, leases, notifications, jobs, pistes]
---

## Objectif utilisateur

Un agent reçoit chaque matin le récapitulatif de ses retards, même si une relance d'une autre agence a échoué.

## Contexte

Réf : **P282.02** du fichier de pistes. Une exception au milieu du passage perdait le récapitulatif, gardé en mémoire ; le nouvel essai saute les échéances déjà marquées, donc ne le recomposait pas. Cause réelle jouée : des identifiants de paiement indéchiffrables.

## Contraintes strictes (métier)

- Le « au plus une fois » de TCK-740 ne change pas : une échéance réservée n'est jamais relancée deux fois.
- `availableProviders()` ne rend que ce qu'`initiate()` acceptera ; une intégration d'agence illisible n'est pas remplacée par la globale.
- Aucun montant ne change.

## Hypothèses (mode sans humain)

- La tâche finit en échec quand une étape a échoué : le nouvel essai reprend les échéances qui n'ont pas pu être réservées.
- L'échéance dont le locataire n'a pas pu être prévenu compte au récapitulatif de l'agent : elle est bien en retard.

## Delta à produire

- [x] `SendLeasePaymentReminders` : sélection, réservation, compte et chaque envoi isolés ; échec rapporté avec ses échéances ; première exception relancée à la fin.
- [x] `PaymentGatewayService::hasCredentials()` : indéchiffrable vaut non rempli, journalisé avec l'identifiant de l'intégration.
- [x] Tests : `SendLeasePaymentRemindersTest`, `PaymentProvidersEndpointTest`.

## Critères d'acceptation

- [x] AC1 — un envoi qui lève : le bailleur, le récapitulatif et les échéances suivantes partent au même passage ; le nouvel essai n'envoie rien de plus.
- [x] AC2 — une intégration illisible : le locataire sans compte est relancé sans lien, et la tâche réussit.
- [x] AC3 — une réservation qui lève est rejouée au nouvel essai.
- [x] AC4 — au payeur, une intégration illisible rend une liste sans ce fournisseur, et 422 à l'initiation, au lieu d'une erreur 500.

## Hors périmètre

- Prévenir l'exploitation quand le nouvel essai réussit : l'alerte de TCK-772 est posée sur `failed()`, donc elle ne part que si tous les essais échouent. C'était déjà le cas.
- Renvoyer la relance au destinataire dont l'envoi a échoué (P282.07 pose la même question, à valider).

## Notes d'implémentation

- `test_tck740_…` simulait un seul appel à l'envoi, puis le rejeu servait la seconde échéance. Il exige maintenant qu'elle soit servie au même passage.
- La première exception est rapportée deux fois : par l'étape, puis par la file quand la tâche échoue.
- Ablation, un retrait à la fois : rappel J-3, locataire, bailleur, récapitulatif, sélection, réservation → 1 rouge chacun ; échec final → 5 rouges ; identifiants illisibles → 2 rouges. Pas d'ablation pour l'isolement du compte au récapitulatif (`compterAuRecapitulatif()`), qu'aucun test ne fait lever.
