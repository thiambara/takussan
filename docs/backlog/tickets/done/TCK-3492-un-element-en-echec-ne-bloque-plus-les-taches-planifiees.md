---
id: TCK-3492
title: "Un élément en échec ne bloque plus les suivants des tâches de bail, de réservation et d'abonnement"
status: done
phase: P1
family: back
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3346]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#15-leasepayment-"
    - "docs/models-spec.md#44-agencysubscription-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [api, baux, reservations, abonnements, planification, pistes]
---

## Objectif utilisateur

Une agence voit ses pénalités, ses baux échus, ses demandes expirées et ses abonnements à jour, même quand un élément d'une autre agence échoue au même passage.

## Contexte

Réf : **P282.03** du fichier de pistes. L'écriture en échec était annulée sans marque : le même élément revenait en tête au passage suivant, et rien ne passait après lui. Critère accordé : V1.

## Décision du porteur

> un seul parcours de balayage, partagé par ces tâches et par les abonnements : chaque élément isolé dans sa transaction, échec signalé par `report()` avec son identifiant, boucle poursuivie, tâche en échec à la fin s'il y en a eu ; ce qui est dû ne change pas ; garde : un test d'architecture (sous `tests/`) refuse une boucle de tâche planifiée hors de ce parcours, avec une liste d'exceptions motivées qui ne fait que rétrécir ; tests : premier élément en échec → les suivants traités, une seule fois

## Hypothèses (mode sans humain)

- Le parcours commun est `App\Support\Jobs\EchecsIsoles`, posé par TCK-3346. La transaction de chaque élément reste celle du service qui l'écrit.
- La garde lit la classe de chaque tâche planifiée et les méthodes de service que cette classe appelle, un seul niveau.

## Delta à produire

- [x] `ApplyLateFeesJob`, `ExpireEndedLeasesJob`, `ConfirmEarlyTerminationsJob`, `CompleteEndedBookingsJob`, `ExpireBookings` : chaque élément isolé, tâche en échec à la fin.
- [x] `BookingExpirationService::expireCounterOffers()` : isolée, et plus retenue par les demandes.
- [x] `AgencySubscriptionService::renewPeriods()` et `processTrialExpirations()` : de même.
- [x] Tests : `BalayagesIsolesTest`.
- [x] Garde : `BalayagesPlanifiesIsolesTest`, avec ses exceptions motivées et leur plafond.

## Critères d'acceptation

- [x] AC1 — Premier élément en échec : les deux suivants sont traités au même passage, et la tâche finit en échec.
- [x] AC2 — L'échec est rapporté avec l'identifiant de l'élément.
- [x] AC3 — Panne finie : le premier passe, les autres ne sont pas retraités (une seule trace chacun).
- [x] AC4 — Une demande en échec ne retient pas les contre-offres échues.
- [x] AC5 — Un refus attendu d'un départ anticipé (pénalité impayée) n'est toujours pas un échec.
- [x] AC6 — Une boucle de tâche planifiée hors du parcours, ou une exception devenue inutile, fait rougir la garde.

## Hors périmètre

- Ce qui est dû : ni les montants, ni les périodes, ni les bornes ne changent.
- Les boucles que la garde range sous « défaut connu » : elles restent à isoler.

## Notes d'implémentation

- Rouge avant correctif : les 8 balayages laissaient le deuxième élément intact ; ablation de l'isolement sur `ExpireEndedLeasesJob` → la garde le nomme, et sans la relance finale → 1 rouge.
- La file rejoue la tâche en échec (`--tries=3`) : les éléments déjà traités ne sont plus sélectionnés.
- `ApplyLateFeesJob` est aussi modifié par #2033 (P294.01) : seule la ligne d'`use` se croise.
- Réparation du 2026-12-24 : #2033 (déjà sur `pre-dev`) apportait deux boucles que la garde a refusées. `rendreLeTempsDeMaintenance()` est isolée (ablation : rouge). `PaiementsEnAttenteDeRejeu::echeances()` est une exception, à dessein : sauter une ligne illisible laisserait pénaliser un loyer déjà payé. Le plafond passe donc de 61 à 62, avant sa première fusion.
