---
id: TCK-4055
title: "Un dialogue s'ouvre avec les valeurs du moment, et vide de la saisie d'avant"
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
    - "docs/features.md#15-transactions--paiements"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-356--dialogues-montés-en-permanence-valeur-de-départ-lue-une-seule-fois"
tags: [front, dialogues, baux, paiements, reservations, pistes]
---

## Objectif utilisateur

Renouveler un bail, encaisser, rendre une caution, ajouter une version ou confirmer une suppression part toujours des valeurs affichées sur la page, sans rien garder de l'ouverture précédente.

## Contexte

Réf : **P356.01**, **P356.02**, **P356.03**, **P356.04**, **P356.05**, **P356.06**, **P356.07**, **P356.08** du fichier de pistes. Ces dialogues restaient montés fermés : leur `useState` lisait la page une seule fois, et chacun avait sa façon de se vider, ou aucune.

## Décision du porteur (déléguée)

> Une brique qui renouvelle la `key`, plutôt qu'une remise à zéro par dialogue.
>
> Fermeture refusée pendant l'envoi, sauf dans le choix du moyen de paiement, où TCK-3992 permet de fermer.
>
> Pas d'ADR : une convention de composant, écrite dans `takussan-web/CLAUDE.md`.

## Contraintes strictes (métier)

- Une session neuve à chaque OUVERTURE, jamais à la fermeture : l'animation de sortie garde son contenu.
- Un dialogue ne se ferme pas pendant son envoi (règle de P287.09), sinon la réouverture permettrait un second envoi.

## Delta à produire

- [x] Brique `neufAChaqueOuverture(Contenu)` (`components/ui/neuf-a-chaque-ouverture.tsx`).
- [x] Convertis : `LeaseRenewalDialog`, `AjouterUneVersion`, `BookingPaymentDialog`, `DepositRefundModal`, `ConfirmActionDialog`, `LeasePaymentDialog`, `InviteOwnerSheet`, `InviteServiceProviderSheet`, `QuoteRejectionModal`, `PaymentProviderPicker`, `SaisirUneDemande`.
- [x] `LeaseDetail` : le compteur d'ouverture propre à « Encaisser » disparaît.
- [x] `PaymentProviderPicker` : le moyen retenu n'est coché que si l'agence l'accepte.
- [x] `InviteServiceProviderSheet` : `aria-pressed` sur les métiers et les zones.

## Critères d'acceptation

- [x] AC1 — Page relue entre le montage et l'ouverture → le dialogue montre les valeurs relues (12 cas).
- [x] AC2 — Rempli, fermé, rouvert → vide, sans l'ancien refus (11 cas).
- [x] AC3 — Échap pendant l'envoi → le dialogue reste (3 cas).
- [x] AC4 — Moyen retenu refusé par l'agence → le premier moyen accepté est coché.

## Hors périmètre

- `CreateRoleDialog` et `DeleteRoleDialog` : leur jeton compare aussi le rôle copié.
- `SaveSearchDialog`, `CreateInvoiceDialog`, `DocumentUploadDialog`, `CreatePayoutDialog`, `CreationDuClient` : déjà vidés, sans valeur de départ en cause.
- Aucune garde automatique : un dialogue neuf qui oublie la brique n'est pas signalé ; la règle est dans `takussan-web/CLAUDE.md`.
