---
id: TCK-4034
title: "Une photo refusée n'arrête plus l'envoi des autres, et l'avertissement compte juste"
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
    - "docs/features.md#18-maintenance--interventions"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-350--gestes-faits-de-plusieurs-requêtes-coupés-au-milieu"
tags: [front, maintenance, photos, pistes]
---

## Objectif utilisateur

Le demandeur dont une photo échoue garde les autres et sait combien manquent.

## Contexte

Réf : **P350.06** du fichier de pistes. Sur les deux formulaires, la boucle entière tenait dans un seul `try` : le premier échec la quittait, et le message disait qu'aucune photo n'était partie.

## Décision du porteur (déléguée)

> sur les deux formulaires de demande d'intervention (locataire et agence), chaque photo est tentée même si une autre a échoué ; si une partie manque, l'avertissement persistant d'aujourd'hui compte juste : « 1 photo sur 3 n'est pas partie » (« 2 photos sur 3 ne sont pas parties »), avec « La demande est créée, avec les autres photos. » ; si aucune n'est passée, le texte actuel reste ; la demande n'est jamais recréée, et la page d'arrivée ne change pas ; textes en `fr` et `en`, texte français en `wo` ; tests, sur les deux formulaires : deuxième refusée → trois envois et « 1 photo sur 3 » ; toutes refusées → le texte actuel ; toutes passées → aucun avertissement

## Contraintes strictes (métier)

- La demande n'est jamais recréée, et la page d'arrivée ne change pas.

## Delta à produire

- [x] `usePhotosDeLaDemande` : l'envoi des photos d'une demande neuve, commun aux deux formulaires.
- [x] Textes `maintenance.form.photos_partial_title` et `photos_partial_body` (`fr`, `en`, texte français en `wo`).

## Critères d'acceptation

- [x] AC1 — Deuxième refusée sur trois → trois envois et « 1 photo sur 3 n'est pas partie ».
- [x] AC2 — Toutes refusées → le texte d'avant.
- [x] AC3 — Toutes passées → aucun avertissement.
- [x] AC4 — Une seule création, sur les deux formulaires.

## Hors périmètre

- L'ajout des photos manquantes depuis la fiche (reste de P222.01, au porteur).

## Notes d'implémentation

- `photos-de-la-demande.test.tsx` joue les deux formulaires et absorbe `MaintenanceForm.echec-photos.tck-2146.test.tsx` ainsi que le cas « le premier échec arrête l'envoi » (P236.02), que la décision renverse.
- Ablation : arrêt au premier échec → 6 rouges ; compte retiré → 4 rouges.
