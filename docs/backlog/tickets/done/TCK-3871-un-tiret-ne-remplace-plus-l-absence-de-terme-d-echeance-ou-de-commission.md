---
id: TCK-3871
title: "Un tiret ne tient plus lieu de « sans terme », « sans échéance » ou de commission"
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
    - "docs/features.md#15-transactions--paiements"
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#25-invoice-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-333--ce-que-lécran-ou-le-document-dit-dune-colonne-vide-face-à-ce-que-le-service-applique"
tags: [api, front, messages, invoices, admin, pdf, pistes]
---

## Objectif utilisateur

Qui lit un bail, une facture ou une agence à l'essai sait ce que la valeur absente veut dire.

## Contexte

Réf : **P333.06** du fichier de pistes. Trois écrans et un PDF rendaient « — » ou rien là où le service applique une règle connue.

## Décision du porteur

> messagerie : un bail sans date de fin y dit « sans terme », comme sa fiche, dans le dossier du fil et le bandeau ; facture : une aide sous l'échéance du dialogue de création dit que sans échéance aucune relance ne partira, et le PDF comme le détail écrivent « sans échéance » ; console : l'en-tête d'une agence à l'essai ajoute la commission de la plateforme à sa ligne d'offre, écrite comme pour une agence abonnée, au bureau et au téléphone, sans rien changer d'autre à l'écran ; le devis d'intervention n'est pas repris, sa validité est obligatoire depuis TCK-592 ; tests : un par écran, avec et sans la valeur ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Ni l'échéance facultative, ni les relances, ni la commission appliquée ne changent.

## Delta à produire

- [x] Messagerie : dossier du fil et bandeau.
- [x] Facture : aide du dialogue, détail, PDF.
- [x] Console : ligne d'offre de l'agence à l'essai, au bureau et au téléphone.

## Critères d'acceptation

- [x] AC1 — Bail sans fin : « sans terme » dans le dossier et le bandeau ; avec une fin, la date.
- [x] AC2 — Facture sans échéance : « Sans échéance » au détail et au PDF ; le dialogue prévient qu'aucune relance ne partira.
- [x] AC3 — Agence à l'essai : « Essai · finit le … · 3 % » ; sans commission servie, la ligne d'avant.

## Hors périmètre

- Le devis d'intervention : sa validité est obligatoire depuis TCK-592.
- La colonne « Échéance » de la liste des factures garde son tiret : elle n'est pas dans la décision.

## Notes d'implémentation

- `FormDatePicker` gagne `aide`, relié au champ par `aria-describedby`.
- Le texte du PDF suit la langue de la requête, comme le statut imprimé à côté ; les intitulés du gabarit restent en français en dur.
- Ablation : les six fichiers remis à leur état d'avant, 1 rouge à l'API et 5 au front.
