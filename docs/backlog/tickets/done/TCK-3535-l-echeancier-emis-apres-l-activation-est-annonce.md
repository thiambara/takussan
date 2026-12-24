---
id: TCK-3535
title: "L'échéancier émis après l'activation est annoncé au locataire"
status: done
phase: P1
family: fullstack
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2375, TCK-2679]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-297--phrases-qui-promettent-un-avis-ou-son-canal-face-à-ce-que-le-code-envoie"
tags: [api, lease, notifications, pistes]
---

## Objectif utilisateur

Le locataire dont l'échéancier arrive après coup apprend ce qu'il doit payer en premier, avant toute relance.

## Contexte

Réf : **P297.06** du fichier de pistes. L'écran de paiements promet « vous serez prévenu dès que la première échéance est émise » ; aucun avis ne partait. Critère accordé : V7.

## Décision du porteur

> un avis au locataire qui a un compte, par cloche et e-mail, quand l'échéancier est émis par `generate-schedule` après l'activation, avec la date et le montant de la première échéance à payer, caution comprise si elle est due d'abord ; ni SMS ni avis au locataire sans compte ; l'activation ordinaire garde son seul avis de bienvenue, sans second envoi ; l'échéancier rattrapé par la tâche de file après un échec envoie le même avis, pour que la phrase de l'écran reste vraie ; tests : émission manuelle → un avis, un seul, avec la bonne première échéance ; activation ordinaire → aucun avis de plus ; rattrapage par la file après un premier échec → un avis ; émission qui n'écrit aucune échéance → aucun

## Hypothèses (mode sans humain)

- Le montant réunit tout ce qui est encore dû à la première date (la caution, ou le loyer et ses charges), comme la relance fusionnée de TCK-2679.
- L'avis n'a pas d'interrupteur de préférence : l'écran le promet sans condition.
- « Après un échec » couvre la nouvelle tentative du worker et la relance d'une tâche en échec définitif.
- Le wolof porte le texte français (langue en pause).

## Delta à produire

- [x] Code `lease_payment.schedule_issued`, cloche et e-mail, sans canal mobile ni contact sans compte.
- [x] `AvisDEcheancierTardif`, appelé par `LeaseService::generateSchedule` et par `GenerateLeasePaymentSchedule` quand elle rattrape un échec.
- [x] L'échec définitif de la tâche écrit l'activité `ops_critical_job_failed` sur le bail.

## Critères d'acceptation

- [x] Émission manuelle : un avis, un seul, avec la date et le montant de la première échéance, caution comprise.
- [x] Activation ordinaire : aucun avis de plus.
- [x] Rattrapage par la file, nouvelle tentative ou tâche relancée : un avis.
- [x] Émission qui n'écrit rien, ou locataire sans compte : aucun.

## Notes d'implémentation

- `queue:retry` remet les tentatives à zéro : `attempts() > 1` ne suffit pas, d'où la trace laissée sur le bail. Conséquence visible : l'échec définitif de cette tâche alerte désormais l'exploitation, comme les autres tâches de bail.
- Un avis qui échoue est rapporté sans faire échouer l'émission : rejouée, elle n'écrirait plus rien.
- Ablations : avis sans condition dans la tâche → 3 rouges ; sans la trace → 1 rouge ; sans l'appel manuel → 4 rouges.
