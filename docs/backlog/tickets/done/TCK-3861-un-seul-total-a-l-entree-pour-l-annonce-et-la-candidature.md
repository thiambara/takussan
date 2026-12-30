---
id: TCK-3861
title: "Un seul total à l'entrée pour l'annonce, l'assistant, le bail et la candidature"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#5-booking"
  adr:
    - "docs/adr/0110-la-candidature-et-l-offre-portent-leurs-conditions-et-leur-dossier.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-333--ce-que-lécran-ou-le-document-dit-dune-colonne-vide-face-à-ce-que-le-service-applique"
tags: [api, front, bookings, properties, leases, argent, pistes]
---

## Objectif utilisateur

Le client lit le même montant à verser sur l'annonce et sur sa candidature.

## Contexte

Réf : **P333.01** du fichier de pistes. L'annonce comptait zéro mois quand l'avance était vide, la candidature oubliait les charges : pour le même bien, 600 000 d'un côté et 900 000 de l'autre.

## Décision du porteur

> un seul calcul du total à l'entrée, partagé par l'annonce, le comparateur, l'assistant, le bail et la candidature : (loyer + charges) × max(1, mois d'avance) + loyer × mois de caution + loyer × mois de frais ; la caution et les frais se comptent sur le loyer seul ; le bloc de l'annonce reste absent quand aucun des quatre champs n'est renseigné ; une avance vide se lit « premier mois » et compte un mois ; la candidature garde les charges du bien dans son instantané (colonne neuve, nullable), et une candidature d'avant garde le total déjà montré ; amendement d'ADR-0110 ; la fixture `cout-d-entree.json` couvre aussi `entryAmount` ; tests : les trois cas de la `Mesure` → même total des deux côtés, 900 000, 920 000 et 1 520 000 ; candidature d'avant inchangée ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `bookings.monthly_charges_at_booking` : `decimal(14,2)`, nullable, écrite par le serveur seul ; permise dans `fields[bookings]`.
- `entry_amount` exige cette colonne sous un sparse fieldset, comme les autres colonnes de l'instantané.

## Contraintes strictes (métier)

- Aucune candidature existante n'est rattrapée.
- L'arrondi est celui de la devise, la moitié vers le haut.

## Delta à produire

- [x] `CoutDEntree::total()`, lu par `CoutDEntree::pour()` et `BookingConditions::entryAmount()`.
- [x] Migration, modèle et ressource de la réservation.
- [x] Jumelle du front : `coutDEntreeTotal` et `totalALEntreeDuBail`.
- [x] « premier mois » sur l'annonce et dans l'assistant.

## Critères d'acceptation

- [x] AC1 — Les trois cas de la mesure rendent 900 000, 920 000 et 1 520 000 des deux côtés.
- [x] AC2 — Une candidature sans charges dans son instantané garde son total.
- [x] AC3 — Chaque cas de la fixture vaut pour la candidature comme pour l'annonce.
- [x] AC4 — Sans aucun des quatre champs, l'annonce n'a pas de bloc.

## Hors périmètre

- La base du loyer, la caution et les frais ne changent pas.
- `docs/features.md` et `docs/models-spec.md` décrivent encore les deux anciennes formules : à reporter par `/sync-specs`.

## Notes d'implémentation

- L'annonce s'arrondissait en flottant, la candidature en décimal au centime : la formule commune est en décimal, à l'unité de la devise.
- Dans l'assistant, une avance vide ferait afficher un total fait des seules charges tant que le loyer manque : le total attend le loyer.
- Ablations : avance vide comptée zéro au front, 9 rouges ; charges retirées de la formule de l'API, 14 rouges.
