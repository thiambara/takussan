---
id: TCK-4075
title: "Renvoyer une demande n'efface plus ce que le premier envoi disait"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  adr:
    - "docs/adr/0101-le-fil-commercial-vit-dans-la-fiche-client.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-375--demandes-réécrites-en-place-au-renvoi"
tags: [api, kyc, visites, audit, pistes]
---

## Objectif utilisateur

Un second envoi ne fait perdre ni sa place, ni son auteur, ni la décision précédente.

## Contexte

Réf : **P375.01**, **P375.02** du fichier de pistes. « Soumettre » deux fois repoussait le dossier de l'agence dans la file ; choisir la suite d'une visite faisait d'un collègue l'auteur du compte rendu.

## Décision du porteur (déléguée)

> Le compte rendu porte le nom de qui a écrit son contenu actuel ; l'auteur d'avant se lit au journal.

## Contraintes strictes (métier)

- La note libre d'un compte rendu n'entre jamais au journal (ADR-0101).
- Le dossier est jugé sous verrou.

## Delta à produire

- [x] `KycWorkflowService::submit()` : sans effet sur un dossier déjà soumis.
- [x] `VisitReportService::write()` : auteur et date liés au contenu ; événement `visit.report_changed` au journal, nommé en français et en anglais.

## Critères d'acceptation

- [x] AC1 — Second envoi → même `submitted_at`, aucun avis, aucune ligne au journal.
- [x] AC2 — Suite seule ou même contenu renvoyé → auteur et date inchangés ; contenu changé → auteur neuf et une ligne au journal, sans la note.

## Hors périmètre

- Une pièce ajoutée à un dossier déjà soumis se lit dans le dossier, sans nouvel avis.
