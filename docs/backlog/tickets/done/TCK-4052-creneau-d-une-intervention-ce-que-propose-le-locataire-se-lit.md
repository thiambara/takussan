---
id: TCK-4052
title: "Créneau d'une intervention : ce que propose le locataire se lit et se fixe, un passage dépassé ne se transmet pas"
status: done
phase: P1
family: full
estimate: L
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  models:
    - "docs/models-spec.md"
  adr:
    - "docs/adr/0118-interventions-motif-d-annulation-telephone-du-demandeur-et-demande-de-creneau.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-354--créneau-dune-intervention-quand-son-prestataire-refuse-est-retiré-ou-remplacé"
tags: [api, front, interventions, prestataires, messagerie, pistes]
---

## Objectif utilisateur

Qui doit répondre au locataire lit ses créneaux et en fixe un d'un clic ; le prestataire propose le sien ; aucun avis n'annonce une date passée ; l'agence sait, avant une pause, quels passages elle laisse.

## Contexte

Réf : **P354.01**, **P354.03**, **P354.04**, **P354.06**, **P354.07** du fichier de pistes. Les créneaux du locataire n'étaient lisibles sur aucun écran de l'agence ou du prestataire, un remplaçant héritait d'une date passée, un refus éteignait la demande du locataire dans le fil, et une pause fermait des passages sans le dire.

## Décision du porteur

> **P354.01** — ADR-0118, amendement du 2026-12-26, point 1 : en tête de la fiche de l'agence, du bailleur et du prestataire, un bloc « Le locataire propose » montre les créneaux, sa note et, pour chaque créneau encore à venir, « Fixer ce créneau », qui envoie le `PATCH` existant ; un prestataire qui n'a pas encore accepté lit les créneaux sans bouton ; un créneau passé se lit sans bouton ; tests : deux créneaux → deux dates lisibles sur les trois fiches, le clic envoie l'instant choisi et le bloc disparaît ; prestataire non accepté → aucun bouton ; sans demande → aucun bloc ; textes en `fr` et `en`, texte français en `wo`
>
> **P354.03** — ADR-0118, amendement du 2026-12-26, point 3 : dans `assign`, changer de prestataire vide un passage dépassé, l'ancienne date au journal, et garde un passage à venir, par la fiche, le `PATCH` et la passation du portefeuille ; l'avis d'étape au locataire ne date qu'un passage à venir ; tests : passage vieux de quatre jours, par chaque voie → date vide, avis sans date, remplaçant sans créneau dépassé ; passage à venir → gardé et daté ; même prestataire → inchangé ; textes en `fr` et `en`, texte français en `wo`
>
> **P354.04** — ADR-0118, amendement du 2026-12-26, point 2 : le refus et le retrait du prestataire n'éteignent plus `maintenance.slot_requested`, qui attend l'agence jusqu'à ce qu'un créneau soit posé ; ils éteignent toujours les devis ; ceci revient sur l'extinction décidée dans TCK-2967 ; le prestataire suivant lit la demande par l'écran de P354.01 ; tests : demande puis refus, ou retrait → l'agent reste attendu ; créneau posé → il ne l'est plus ; demande terminée → il ne l'est plus ; devis en attente → éteint
>
> **P354.06** — ADR-0118, amendement du 2026-12-26, point 4 : sur la carte « À accepter » et sur la fiche, un troisième bouton, « Proposer un créneau », entre « J'accepte » et « Je refuse », ouvre sur place le champ et les textes de l'assistant d'entrée et envoie `scheduled_at` avec l'acceptation ; un 422 s'écrit sous le champ ; tests : acceptation avec et sans créneau, sur les deux écrans ; date passée → erreur sous le champ, rien d'accepté ; reste : déplacer un passage déjà accepté ; textes en `fr` et `en`, texte français en `wo`
>
> **P354.07** — ADR-0118, amendement du 2026-12-26, point 5 : avant la pause d'une collaboration, le dialogue dit combien de passages à venir ce prestataire a dans l'agence, les liste avec leur date et leur bien, et mène à chacun pour le confier à quelqu'un d'autre ; la pause reste possible sans le faire et garde ses effets ; tests : passages à venir → comptés et listés ; passés, terminés ou d'une autre agence → non ; aucun → le dialogue actuel ; textes en `fr` et `en`, texte français en `wo`

## Décision du porteur (déléguée)

> Faute d'écran existant, la pause, son dialogue et la reprise entrent dans le carnet des prestataires, dans le menu de chaque ligne ; sans la reprise, une pause aurait été sans retour à l'écran.
>
> « Dépassé » se juge à l'heure du passage, pas au jour.
>
> Un devis soumis après une demande de créneau ne la périme plus dans le fil.
>
> Le reste de P354.02 est livré ici, le même corps d'acceptation étant modifié.

## Contraintes strictes (métier)

- ADR-0118, amendement du 2026-12-26, précisé le 2026-12-27.
- Un passage à venir se garde quand le prestataire change ; un passage dépassé se vide.
- La pause garde ses effets et reste possible sans rien confier.

## Delta à produire

- [x] `MaintenanceRequestService::assign()` : un passage dépassé est vidé quand le prestataire change, l'ancienne date au journal ; `NotifyMaintenanceParticipants` ne date qu'un passage à venir.
- [x] `CodesDuFil` et `NonLus` : refus, retrait et devis postérieur n'éteignent plus `maintenance.slot_requested`.
- [x] `MaintenanceRequestPolicy::setSchedule` et `abilities.can_set_schedule`.
- [x] `POST …/accept` : `expected_scheduled_at`, 409 `maintenance.schedule_changed_since_read`.
- [x] `GET /api/agencies/{agency}/service-providers/{sp_profile}/upcoming-visits` ; `meta.paused_count` au carnet.
- [x] Écrans : bloc « Le locataire propose » sur les fiches de l'agence, du bailleur et du prestataire ; « Proposer un créneau » sur la carte « À accepter » et la fiche ; « Mettre en pause », « Reprendre » et filtre « En pause » au carnet ; `?geste=reassigner` ouvre le choix d'un autre prestataire.

## Critères d'acceptation

- [x] AC1 — Deux créneaux proposés → deux dates lisibles, le clic envoie l'instant choisi ; prestataire qui n'a pas accepté → aucun bouton ; créneau passé → lisible sans bouton ; aucune demande → aucun bloc.
- [x] AC2 — Passage vieux de quatre jours, prestataire changé par la fiche, le `PATCH` ou la passation → date vide et avis sans date ; passage à venir → gardé et daté ; même prestataire → inchangé.
- [x] AC3 — Demande de créneau puis refus ou retrait → l'agent reste attendu ; créneau posé ou demande terminée → il ne l'est plus ; devis en attente → éteint.
- [x] AC4 — Acceptation avec et sans créneau, sur les deux écrans ; date refusée → erreur sous le champ, rien d'accepté.
- [x] AC5 — Avant la pause → passages à venir comptés et listés ; passés, terminés ou d'une autre agence → non ; aucun → dialogue simple.

## Hors périmètre

- Rendre à l'agence les passages d'un prestataire mis en pause.
- Avis au locataire lors d'une pause.
