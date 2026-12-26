---
id: TCK-3856
title: "État des lieux, dossier de modération, coût réel et plafond de travaux disent leur devise"
status: done
phase: P2
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
    - "docs/features.md#19-état-des-lieux--inventaires"
  models:
    - "docs/models-spec.md#34-ownerprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-328--clés-attendues-par-le-front-et-absentes-de-leur-ressource--la-devise-surtout"
tags: [back, front, devises, pistes]
---

## Objectif utilisateur

Qui lit une caution, une retenue, un prix, un coût ou un plafond le lit dans sa vraie monnaie.

## Contexte

Réf : **P328.07** du fichier de pistes. Quatre écrans écrivaient un montant en francs parce que sa devise ne leur était pas servie, ou n'était pas déclarée.

## Décision du porteur

> état des lieux : `ContexteDuBail` déclare `currency`, et la caution comme les retenues s'écrivent dans la devise du bail ; dossier de modération : l'API sert la devise du bien et l'écran l'écrit ; coût réel d'une intervention et plafond de travaux d'un bailleur : devise de l'agence, champ de saisie du plafond compris ; la comparaison d'un plafond avec un devis d'une autre devise ne change pas et reste à décider plus tard ; tests : bail en euros, retenue de 150 → « 150 € » ; agence en euros → coût et plafond en euros, champ compris ; en francs, rien ne change

## Delta à produire

- [x] État des lieux : `ContexteDuBail` déclare `currency` ; caution, total des retenues et retenue d'un élément la prennent.
- [x] Dossier de modération : `currency` du bien à côté de `price`, sur la fiche et les deux annonces d'un doublon.
- [x] Interventions : `property.agency.currency` ; coût réel sur les deux fiches et la ligne du bailleur, plafond dans son rappel.
- [x] Fiche du bailleur : `currency` de l'agence ; plafond lu et saisi dans cette devise.
- [x] Tests des deux côtés.

## Critères d'acceptation

- [x] AC1 — Bail en euros, retenue de 150 : « 150,00 € », sur une caution de « 1 000,00 € », au téléphone et au bureau.
- [x] AC2 — Agence en euros : coût réel et plafond en euros, champ de saisie compris (deux décimales admises).
- [x] AC3 — En francs, rien ne change.

## Hors périmètre

- La comparaison d'un plafond avec un devis d'une autre devise.

## Reste à faire

- Le rapport de fin d'intervention en PDF, la facture brouillon du prestataire et l'arrondi du coût saisi prennent encore la devise du devis, le franc sans devis, au lieu de celle de l'agence.

## Notes d'implémentation

- La devise du plafond est servie à part de `figures` : un bailleur invité n'a pas de chiffres du mois, mais peut avoir un plafond.
- Le rappel du plafond prenait la devise du devis : une agence en francs lisait « 150 000 € » devant un devis en euros.
- La ligne « en cours » du bailleur montre le coût réel ou, à défaut, le devis : chacun garde sa devise.
- Ablation : chaque test a rougi avant son correctif, 3 à l'API et 8 à l'écran.
