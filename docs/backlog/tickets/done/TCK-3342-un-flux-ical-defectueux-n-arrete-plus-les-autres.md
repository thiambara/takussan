---
id: TCK-3342
title: "Un calendrier importé défectueux n'arrête plus la synchronisation des autres"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#81-propertycalendarfeed-"
  adr:
    - "docs/adr/0041-calendrier-ical-export-par-jeton-et-import-de-flux.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-282--balayages-planifiés-qui-nisolent-pas-un-élément-en-échec"
tags: [api, bookings, calendar, jobs, pistes]
---

## Objectif utilisateur

Un bailleur voit les nuits vendues ailleurs bloquées ici, même quand le calendrier d'un autre bailleur est cassé.

## Contexte

Réf : **P282.01** du fichier de pistes. La tâche horaire promettait qu'un flux en échec est compté et jamais levé, mais seul le refus d'appel sortant l'était : une adresse indéchiffrable, un UID à octet nul ou un flux supprimé pendant son téléchargement arrêtait la tâche, et les flux suivants n'étaient plus lus.

## Contraintes strictes (métier)

- Tout échec d'un flux compte pour l'avis au bailleur du troisième échec consécutif (ADR-0041 § 5).
- Une suppression faite par le bailleur n'est ni un échec, ni une erreur à rapporter.

## Hypothèses (mode sans humain)

- Un échec interne porte le motif `internal_error` dans `last_error` : c'est un code, et aucun écran ne l'affiche.
- Un UID qui n'a que des caractères de contrôle vaut un UID absent : l'événement est ignoré, comme les autres sans UID.
- Un avis de conflit qui lève ne met pas le flux en échec, puisque l'import a abouti.

## Delta à produire

- [x] `SyncPropertyCalendarFeedsJob` : chaque flux isolé, l'exception rapportée.
- [x] `PropertyCalendarSyncService::sync()` : toute exception comptée par `recordFailure()` ; rien d'écrit si le flux, relu sous verrou, a disparu ; avis de conflit isolés.
- [x] `IcalReader` : caractères de contrôle retirés de l'UID.
- [x] Tests : `SyncPropertyCalendarFeedsTest`, `IcalTest`.

## Critères d'acceptation

- [x] AC1 — un flux qui lève entre deux autres : les deux autres sont importés, lui passe en échec, et son bailleur est prévenu au troisième passage.
- [x] AC2 — un UID à octet nul synchronisé deux fois garde sa plage.
- [x] AC3 — un flux supprimé pendant son téléchargement n'écrit rien et n'arrête pas le suivant.

## Hors périmètre

- L'alerte au premier échec de cette tâche (P282.08) et les autres balayages (P282.03 à P282.07), à valider par le porteur.

## Notes d'implémentation

- Une plage gardée sous un UID tronqué se répare seule au premier passage : la nouvelle clé crée sa plage, l'ancienne disparaît comme un événement disparu.
- `recordFailure()` relit le flux : l'import annulé laisse sur l'objet en mémoire un compteur remis à zéro.
- Ablation, un retrait à la fois (68 tests) : `try` de la tâche, `catch` du service, relecture sous verrou, isolement des avis → 1 rouge chacun ; nettoyage de l'UID → 2 rouges.
