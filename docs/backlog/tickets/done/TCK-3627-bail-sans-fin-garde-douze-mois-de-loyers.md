---
id: TCK-3627
title: "Un bail sans date de fin garde douze mois de loyers à venir"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, front, baux, loyers, notifications, pistes]
---

## Objectif utilisateur

L'agence n'a rien à faire pour que le loyer d'un bail sans date de fin continue d'être demandé après sa première année.

## Contexte

Réf : **P299.03** du fichier de pistes, `validé` par le porteur. L'activation écrit douze loyers et rien ne les suivait : au treizième mois, ni échéance, ni relance, ni lien de paiement, ni impayé. ADR-0039, amendement du 2026-12-25.

## Décision du porteur

> une tâche garde douze mois de loyers à venir pour tout bail actif sans date de fin, sous le verrou du bail, aux termes en vigueur (révision et charges comprises) ; bail déjà à court : reprise au mois courant, et les mois manquants sont signalés à l'agence sans être créés ; préavis en cours → rien au-delà de la fin effective ; tests : onzième mois → le treizième loyer existe, deux passages → une échéance par mois, bail à court → mois courant créé, trou signalé une fois ; spec : ADR-0039, écrite ou amendée par la session

## Delta à produire

- [x] `ExtendOpenEndedSchedulesJob`, chaque nuit à 3 h 20 UTC : `ProlongationDeLEcheancier` rejuge chaque bail sous son verrou et écrit la suite jusqu'à douze mois.
- [x] `EcheanceDuMois` : l'écriture d'une période, commune à l'activation et à la prolongation (loyer et charges).
- [x] Avis `lease.schedule_gap` aux administrateurs de l'agence (au bailleur si le bail n'a pas d'agence), et trace `lease_schedule_gap` dans l'historique du bail.
- [x] Tests : `ExtendOpenEndedSchedulesJobTest`.

## Critères d'acceptation

- [x] AC1 — Au onzième mois, le treizième loyer existe, et douze loyers sont à venir.
- [x] AC2 — Deux passages : une échéance par mois.
- [x] AC3 — Bail à court : le mois courant est créé, les mois manquants ne le sont pas et sont signalés une fois.
- [x] AC4 — Préavis en cours : rien au-delà de la fin effective.
- [x] AC5 — Une révision vaut à partir de sa date d'effet ; les charges suivent le loyer.
- [x] AC6 — Bail avec date de fin, terminé, de vente ou sans échéancier : inchangé.
- [x] AC7 — Un bail en échec n'arrête pas les suivants.

## Hors périmètre

- L'activation écrit toujours douze loyers depuis le début du bail ; la première nuit complète s'il en manque.
- `lease.schedule_exists` : générer de nouveau reste refusé.
- Déclarer d'un coup les loyers passés d'un bail (angle 324).

## Notes d'implémentation

- Hypothèse : le loyer du mois courant écrit après son jour de paiement est dû le jour où il est écrit. Daté du passé, il serait pénalisé la nuit suivante sans avoir jamais été demandé.
- Un loyer annulé ou supprimé compte comme connu : l'agence l'a retiré, la tâche ne le remet pas et ne le signale pas.
- Les trous se cherchent depuis le premier loyer connu, pas depuis le dernier : l'agence qui a saisi à la main le mois courant cachait sinon les mois d'avant.
- Un trimestre entamé d'un bail à court ne facture que ses mois restants.
- La trace du trou fait foi pour « une fois ». Un avis qui échoue est rapporté et n'est pas rejoué.
- Le texte `wo` neuf est le texte français.
- Ablations : fin effective ignorée, 1 rouge ; mois passés créés, 2 ; trace ignorée, 1 ; révision ignorée, 1 ; échéance datée du passé, 1 ; loyers annulés non comptés, 1.
