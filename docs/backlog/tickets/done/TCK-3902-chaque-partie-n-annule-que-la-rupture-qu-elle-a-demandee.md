---
id: TCK-3902
title: "Chaque partie n'annule que la rupture de bail qu'elle a demandée"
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
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-334--écritures-dapi-qui-reposent-un-état-actif-sans-lire-celui-quelles-remplacent"
tags: [api, front, leases, notifications, pistes]
---

## Objectif utilisateur

Le locataire qui a donné congé, ou le bailleur qui a demandé la rupture, ne voit plus l'autre partie défaire sa demande.

## Contexte

Réf : **P334.01** du fichier de pistes. L'annulation d'une rupture était ouverte à toute personne qui pouvait en demander une : le bailleur effaçait le congé de son locataire, et l'inverse, avec l'indemnité.

## Décision du porteur

> chaque partie n'annule que la rupture qu'elle a demandée ; le personnel de l'agence annule la sienne et celle du bailleur, jamais le congé du locataire ; une demande ancienne sans auteur connu ne s'annule que par le personnel, ou par le bailleur si le bail n'a pas d'agence ; `cancel_early_termination` rend la même réponse que la policy et l'écran la suit ; le bandeau dit qui a demandé, l'avis dit qui a annulé, et le journal garde le demandeur, la date d'effet, le motif et la facture annulée ; tests : congé du locataire annulé par le bailleur ou l'agence → 403, par lui → 200 ; rupture du bailleur annulée par le locataire → 403, par lui ou l'agence → 200 ; capacité et réponse HTTP égales dans chaque cas ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- La capacité `cancel_early_termination` et la réponse HTTP disent la même chose dans chaque cas.
- La partie se lit sur le compte du demandeur, jamais sur `requested_by_role`, envoyé par l'appelant.

## Delta à produire

- [x] Policy : l'annulation selon la partie qui a demandé ; rejugée sous verrou par le service.
- [x] Fiche du bail : `early_termination_requested_by_party`, que le bandeau nomme.
- [x] Avis d'annulation, cloche et courriel : qui a annulé.
- [x] Journal : demandeur, partie, date d'effet, motif et facture annulée.

## Critères d'acceptation

- [x] AC1 — Congé du locataire : bailleur et agence → 403, locataire → 200.
- [x] AC2 — Rupture du bailleur : locataire → 403, bailleur et agence → 200 ; rupture de l'agence : agence seule.
- [x] AC3 — Auteur inconnu : le personnel, ou le bailleur d'un bail sans agence.
- [x] AC4 — Le bandeau et l'avis nomment la partie, vente comprise.

## Hors périmètre

- Qui peut demander ou confirmer une rupture : rien ne change.

## Notes d'implémentation

- Hors préavis, la policy garde le droit de demander : le refus reste le 422 du service, pas un 403.
- Une seconde demande posée entre la lecture et le verrou ne s'annule pas : le service compare le demandeur jugé à celui de la ligne.
- Sur un bail sans agence, un demandeur qui n'est ni le locataire ni le bailleur du jour (titulaire changé) compte pour le côté du bailleur, sinon personne ne pourrait annuler.
- Ablation : policy et service d'origine, 9 rouges sur 28 dans `GestesDuBailTest`.
