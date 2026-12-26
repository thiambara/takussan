---
id: TCK-4017
title: "Au moment d’encaisser, chaque échéance dit si c’est un loyer, une caution ou des charges"
status: done
phase: P1
family: front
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
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-349--encaissement-saisi-par-erreur-à-la-main"
tags: [front, baux, paiements, pistes]
---

## Objectif utilisateur

Choisir la bonne échéance dans « Enregistrer un paiement » sans confondre la caution et le premier loyer.

## Contexte

Réf : **P349.07** du fichier de pistes. La caution et le premier loyer ont souvent le même montant et le même premier jour : la liste les montrait à l'identique.

## Décision du porteur (déléguée)

> dans le dialogue « Enregistrer un paiement » du bail, chaque choix de la liste « Échéance » commence par son type, avec les mots que la page « Argent » a déjà : « Loyer », « Charges », « Caution », « Régularisation », « Pénalité de retard » ; la période et le montant d'aujourd'hui suivent, inchangés, sauf pour la caution qui ne montre qu'une date ; sur une vente, quand l'écran qui ouvre le dialogue connaît le type du bail (fiche du bail, fiche du bien), l'échéance se lit « Acompte » et non « Caution » (ADR-0151) ; le nom de la personne et le bien s'affichent sous le titre quand cet écran les a déjà, sans le mot « locataire » et sans lecture de plus, et rien ne s'affiche quand le nom n'est pas servi ; les échéances proposées, leur ordre, la présélection et ce qui est envoyé à l'API ne changent pas ; textes en `fr` et `en`, texte français en `wo` ; tests : caution et loyer du même montant → deux libellés distincts, la caution avec une seule date ; vente → « Acompte » ; nom et bien lus quand ils sont donnés, absents sinon ; l'échéance choisie part comme avant ; reste : « Acompte » pour une vente ouverte depuis « Impayés », qui dit déjà « Caution », et la caution restituée sans être confrontée à l'argent reçu

## Reste à faire

« Acompte » pour une vente ouverte depuis « Impayés », qui dit déjà « Caution », et la caution restituée sans être confrontée à l'argent reçu

## Contraintes strictes (métier)

- Les échéances proposées, leur ordre, la présélection et ce qui est envoyé à l'API ne changent pas.
- Aucune lecture de plus : le nom, le bien et le type du bail viennent de l'écran qui ouvre le dialogue.

## Delta à produire

- [x] `LeasePaymentDialog` : type en tête (mots de `admin.finances.argent.periode`), une seule date pour la caution, « Acompte » sur une vente.
- [x] Props facultatives `typeDuBail`, `personne`, `bien`, données par la fiche du bail, la fiche du bien et « Impayés ».

## Critères d'acceptation

- [x] AC1 — Caution et loyer du même montant → deux libellés distincts, la caution avec une seule date.
- [x] AC2 — Vente → « Acompte ».
- [x] AC3 — Nom et bien lus quand ils sont donnés, absents sinon.
- [x] AC4 — L'échéance choisie part comme avant.

## Hors périmètre



## Notes d'implémentation

- Ablation : tests joués sur l'ancien dialogue → 3 rouges, les 11 autres verts.
- Les types sont recopiés sous `lease.payment.types` : lus sous `admin.finances`, ils s'affichaient en clé brute sur la fiche du bail, où l'espace `admin` n'est pas servi (`check:i18n-namespaces`).
