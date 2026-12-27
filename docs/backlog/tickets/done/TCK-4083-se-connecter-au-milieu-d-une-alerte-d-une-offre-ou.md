---
id: TCK-4083
title: "Se connecter au milieu d'une alerte, d'une offre ou d'un dossier ne fait plus rien perdre"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-383--saisie-perdue-quand-un-bouton-envoie-se-connecter"
tags: [front, connexion, alertes, reservations, pistes]
---

## Objectif utilisateur

Une personne qu'un bouton envoie se connecter retrouve son geste et sa saisie au retour.

## Contexte

Réf : **P383.01**, **P383.02**, **P383.03** du fichier de pistes. Seul le tunnel de réservation gardait la saisie (TCK-3994) ; l'alerte, l'offre et le dossier la perdaient.

## Contraintes strictes (métier)

- La saisie reste dans l'onglet, jamais dans l'adresse, une heure au plus.
- Ni e-mail ni numéro gardés ; la case des conditions se recoche.

## Delta à produire

- [x] `lib/saisie-gardee.ts` : garder, lire, oublier.
- [x] `RepriseDeLAlerte` dans la coque publique.
- [x] `PropertyReservationDialog` : retour `?action=reserver` pour l'offre aussi, lien de connexion sur un 401, saisie rendue.
- [x] `SaveSearchDialog` : lien de connexion sur un 401.

## Critères d'acceptation

- [x] AC1 — Alerte commencée, connexion → boîte rouverte avec critères, nom et case ; autre page → rien.
- [x] AC2 — Offre refusée en 401 → lien ; au retour montant, date et message ; conditions décochées.
- [x] AC3 — Saisie d'un bien → jamais rendue sur un autre.

## Hors périmètre

- Les liens d'invitation et la session coupée dans la console (TCK-3722).
- Le tunnel de réservation (TCK-3994).
