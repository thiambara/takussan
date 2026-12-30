---
id: TCK-3500
title: "Une délégation, une étape des boosts ou un calendrier en échec n'arrête plus le reste, et l'échec d'une tâche de bail, de réservation ou de calendrier prévient au premier"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-772, TCK-3342, TCK-3346, TCK-3492]
blocks: []
spec_refs:
  features: []
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [api, delegations, boosts, calendrier, planification, alertes, pistes]
---

## Objectif utilisateur

Une délégation échue se ferme et des crédits échus s'expirent même quand un autre élément échoue ; l'exploitant l'apprend au premier échec, pas au vingtième.

## Contexte

Réf : **P282.08** du fichier de pistes. Critères accordés : V1 (`boosts:tick` expire des crédits) et V7 (alertes neuves au premier échec).

## Décision du porteur

> les délégations s'isolent une à une et les expirations passent d'abord ; chaque étape de `boosts:tick` s'isole, expiration des crédits comprise, par le parcours de P282.03 ; `AlertsOnFirstFailure` s'étend aux tâches de bail, de réservation et de calendrier ; les règles d'expiration ne changent pas ; tests : première activation en échec → l'échue expire ; une étape du tick en échec → les autres jouées

## Hypothèses (mode sans humain)

- « Tâches de bail, de réservation et de calendrier » : les six que nomme le constat (dont les rappels de visite), plus `ExpirePendingBookingsJob`, qui expire aussi des réservations.
- `SyncPropertyCalendarFeedsJob` avalait ce que le service ne savait pas compter : l'alerte n'aurait jamais pu partir. Il finit maintenant en échec dans ce seul cas ; un flux injoignable reste compté par le service, sans alerte.

## Delta à produire

- `ProcessRoleDelegationsJob` : expirations d'abord, chaque délégation par `EchecsIsoles`.
- `BoostsTick` : les six étapes par `EchecsIsoles`, commande en échec s'il y en a eu un ; la ligne de sortie dit `failed` pour l'étape en cause.
- `AlertsOnFirstFailure` sur sept tâches de plus.
- `BalayagesPlanifiesIsolesTest` : deux exceptions de moins (61).

## Critères d'acceptation

- [x] Première activation en échec : l'autre s'active, l'échue expire, la tâche finit en échec.
- [x] Clôture d'un boost en échec : les crédits échus s'expirent, le préavis part, et le tick suivant clôt le boost sans expirer deux fois.
- [x] Chaque tâche étendue écrit `ops_critical_job_failed` au premier échec, sans le message de l'exception.

## Hors périmètre

- Les boucles à l'intérieur des étapes des boosts (`endExpired`, `reconcileAll`, `expireDue`…) : un élément en échec y arrête encore les suivants de la même étape. Elles restent « défaut connu » dans la garde.
- `expirePendingBookings` garde son propre `try` et n'échoue pas pour une demande en échec : l'alerte n'y couvre que l'échec de la tâche entière.

## Notes d'implémentation

- Une délégation programmée dont la fin est déjà passée (planificateur arrêté) s'activait puis expirait au même passage. Elle expire maintenant au passage suivant, cinq minutes plus tard ; aucun droit n'en sort, `scopeActive` relit `ends_at`.
- Ablations : activation non isolée, code de sortie du tick forcé à zéro, relance finale du calendrier retirée ; un rouge chacune.
