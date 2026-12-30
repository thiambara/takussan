---
id: TCK-4044
title: "Accepter une intervention par le lien ne remet plus l'ancienne date du passage"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md#21-maintenancerequest-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-354--créneau-dune-intervention-quand-son-prestataire-refuse-est-retiré-ou-remplacé"
tags: [api, front, maintenance, lien-d-action, pistes]
---

## Objectif utilisateur

Le prestataire qui accepte par le lien s'engage sur la date que l'agence tient aujourd'hui, pas sur celle qu'il avait lue avant qu'elle change.

## Contexte

Réf : **P354.02** du fichier de pistes. La page du lien renvoyait la date lue sous `scheduled_at` ; l'API l'écrivait, et défaisait le déplacement fait par l'agence entre-temps.

## Décision du porteur (déléguée)

> la page du lien n'envoie plus la date lue comme un créneau proposé : elle l'envoie sous `expected_scheduled_at`, nul si aucune date n'était fixée, et même si la date est passée ; l'API la compare, sous le verrou de l'acceptation, à la date de l'intervention, par l'instant ; si elle diffère, 409 `maintenance.schedule_changed_since_read`, rien n'est écrit et le lien n'est pas consommé ; la page relit alors le lien, montre la date actuelle et dit « La date du passage a changé. Relisez-la avant d'accepter. », le bouton restant actif ; si elle est la même, l'acceptation garde la date et n'envoie aucun avis de passage ; sans cette clé, l'acceptation se fait comme aujourd'hui sans date, et `scheduled_at` reste accepté par la route pour proposer un créneau ; textes en `fr` et `en`, texte français en `wo` ; tests : date déplacée entre la lecture et l'acceptation → 409, date de l'agence gardée, `accepted_at` nul, aucun avis, puis acceptation après relecture → 200 ; date retirée ou posée entre-temps → 409 ; date inchangée, passée ou absente → 200 ; reste : la même vérification sur « J'accepte » dans l'application, où la date affichée peut aussi avoir changé

## Contraintes strictes (métier)

- Un refus n'écrit rien et ne consomme pas le lien.
- La comparaison se fait par l'instant, sous le verrou de l'acceptation.

## Delta à produire

- [x] `expected_scheduled_at` dans `GesteParLienRequest` (`maintenance_request.accept` seul), transmis par `GestesParLien::executer`.
- [x] `MaintenanceRequestService::accept` : 409 `maintenance.schedule_changed_since_read`.
- [x] Page du lien : la date lue part sous ce nom ; sur ce refus, le lien est relu et la phrase s'affiche.
- [x] Textes `fr`, `en`, français en `wo`.

## Critères d'acceptation

- [x] AC1 — Date déplacée, retirée ou posée entre la lecture et l'acceptation → 409, date de l'agence gardée, `accepted_at` nul, aucun avis ; après relecture → 200.
- [x] AC2 — Date inchangée, passée ou absente → 200, date gardée, aucun avis de passage.
- [x] AC3 — Sans la clé, l'acceptation reste celle d'avant ; `scheduled_at` propose toujours un créneau.
- [x] AC4 — La page montre la date actuelle et la phrase, le bouton restant actif.

## Hors périmètre

- Reste à faire : la même vérification sur « J'accepte » dans l'application, où la date affichée peut aussi avoir changé.

## Notes d'implémentation

- `accept()` distingue `false` (l'appelant ne dit rien) de `null` (aucune date n'a été lue) : la route de l'application n'envoie rien, et ne change pas.
- Si la relecture rend un autre état (déjà acceptée, lien mort), la page montre celui-ci.
- Ablation : la comparaison retirée → les trois cas « changé » rouges ; la relecture retirée → deux tests du front rouges.
