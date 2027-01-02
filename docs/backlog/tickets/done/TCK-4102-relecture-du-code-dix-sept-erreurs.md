---
id: TCK-4102
title: "Relecture du code : dix-sept erreurs corrigées (paiements, baux, recherche, site hors ligne)"
status: done
phase: P2
family: technique
estimate: L
wave: null
created: 2027-01-02
updated: 2027-01-02
depends_on: []
blocks: []
spec_refs:
  features: []
  models: []
tags: [technique, paiements, baux, recherche, pwa]
---

## Contexte

Relecture d'ensemble demandée par le porteur. Chaque erreur a été lue dans le code, puis reproduite par un test qui
rougit sur l'ancien code (ablation du 2027-01-02).

Signature Wave : [ADR-0046](../../../adr/0046-un-webhook-de-paiement-par-integration.md), amendement du 2027-01-02.

## Critères d'acceptation

Paiements :

- [x] AC1 — la signature Wave se calcule sur l'horodatage suivi du corps, sans point, et n'importe quel `v1` valide suffit.
- [x] AC2 — des remboursements partiels Lemon Squeezy s'additionnent ; seul un remboursement complet marque le paiement remboursé.
- [x] AC3 — la vérification d'un paiement interroge le compte qui l'a ouvert, pas celui qui est actif aujourd'hui.
- [x] AC4 — la première période d'un abonnement pris en fin de mois ne déborde pas sur le mois d'après.

Baux, interventions, invitations :

- [x] AC5 — un bail entré après le jour de paiement a sa première échéance le mois suivant, quelle que soit la fréquence.
- [x] AC6 — un refus tardif ne retire pas la demande au prestataire qui a remplacé le premier.
- [x] AC7 — un devis concurrent ne peut nommer qu'un prestataire de l'agence.
- [x] AC8 — une invitation révoquée pendant son acceptation n'est pas acceptée.

Recherche, relevés, SMS :

- [x] AC9 — la recherche de paiements et le filtre de ville ignorent la casse.
- [x] AC10 — l'export du journal d'activité cherche comme la liste affichée.
- [x] AC11 — le nom du payeur se reconnaît sans ses accents, et les entités d'un relevé OFX sont décodées.
- [x] AC12 — un SMS dont les accents sont dans l'alphabet GSM compte 160 caractères par segment.

Site :

- [x] AC13 — un navigateur qui bloque le stockage local affiche la page, avec des favoris vides.
- [x] AC14 — deux enregistrements d'un même brouillon partent l'un après l'autre ; l'écran ne dit « enregistré » que si c'est vrai.
- [x] AC15 — un téléphone au stockage plein ou bloqué charge quand même les fichiers du site.

Tests :

- [x] AC16 — les trente et un fichiers de test du site qui supposaient l'année 2026 partent d'un jour fixe (`src/test/jour-de-depart.ts`).
