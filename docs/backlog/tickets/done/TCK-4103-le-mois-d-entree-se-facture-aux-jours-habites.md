---
id: TCK-4103
title: "Le mois d'entrée d'un bail se facture aux jours habités, en entier, ou s'offre"
status: done
phase: P2
family: location
estimate: M
wave: null
created: 2027-01-02
updated: 2027-01-02
depends_on: [TCK-4102]
blocks: []
spec_refs:
  features: []
  models: []
tags: [baux, loyers, echeancier]
---

## Contexte

Un locataire entré après le jour de paiement ne devait rien pour la fin de son premier mois. Décision du porteur du 2027-01-02 :
[ADR-0176](../../../adr/0176-le-mois-d-entree-d-un-bail-se-facture-aux-jours-habites.md).

## Critères d'acceptation

- [x] AC1 — un bail neuf facture les jours habités : entrée le 20 janvier à 300 000 F, 116 129 F dus le 20, puis 300 000 F le 5 février.
- [x] AC2 — « mois entier » et « offert » se choisissent au formulaire, au panneau d'une candidature et sur un brouillon.
- [x] AC3 — les charges suivent la même part ; une révision de loyer la garde.
- [x] AC4 — au trimestre, ce mois a sa propre échéance et les périodes pleines commencent le mois suivant.
- [x] AC5 — le total à l'entrée égale ce que l'échéancier facturera.
- [x] AC6 — le contrat imprime le choix ; un bail antérieur et un renouvellement gardent leur règle.
