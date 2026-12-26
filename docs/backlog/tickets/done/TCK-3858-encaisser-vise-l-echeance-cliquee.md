---
id: TCK-3858
title: "« Encaisser » sur une échéance du bail ouvre le dialogue sur cette échéance"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-322--page-de-lespace-restaurée-par-précédent-après-un-geste-fait-sur-la-page-suivante"
tags: [front, baux, encaissement, pistes]
---

## Objectif utilisateur

L'agent qui clique « Encaisser » sur le loyer de mai règle le loyer de mai, sans le rechercher dans une liste.

## Contexte

Réf : **P322.06**. La fiche du bail montait le dialogue d'emblée, fermé et sans échéance ; il ne lit `paiementInitial` qu'à son montage. Le champ « Échéance » restait vide.

## Delta à produire

- [x] `LeaseDetail` : un dialogue neuf à chaque ouverture (`key` sur un compteur), fermé sans être démonté.
- [x] `LeasePaymentDialog` : la date proposée est posée dès les valeurs de départ.
- [x] Test avec le vrai dialogue et la vraie écriture.

## Critères d'acceptation

- [x] AC1 — « Encaisser » sur une ligne : cette échéance est choisie ; fermé, puis une autre ligne : l'autre.
- [x] AC2 — Le geste principal vise l'échéance en retard.
- [x] AC3 — La date du jour est proposée à l'ouverture, comme avant.

## Hors périmètre

- L'encaissement lui-même : ni montant, ni règle de date touchés.

## Notes d'implémentation

- Piège : monté DÉJÀ ouvert, ses échéances en mémoire, le dialogue perdait la date proposée. `resetField` passe avant que le champ, rendu dans un portail, soit enregistré : il ne fait alors rien. « Impayés », qui monte ainsi, y était exposé à la seconde ouverture sur un même bail.
- La clé est un compteur, pas l'échéance : rouvrir la même ligne après y avoir choisi un autre mois rend bien la ligne cliquée.
- Ablation : voir la ligne `Mesure` de l'entrée.
