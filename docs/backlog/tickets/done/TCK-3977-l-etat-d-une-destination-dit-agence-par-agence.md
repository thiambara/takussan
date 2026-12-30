---
id: TCK-3977
title: "Le titulaire lit l'état de sa destination de paiement pour chaque agence qui le paie"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-2863, TCK-2864, TCK-3583]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#76-payoutmethod-"
    - "docs/models-spec.md#78-payoutmethodverification-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-335--écrans-communs-de-app-ouverts-par-un-prestataire-sans-agence-dans-son-profil"
tags: [back, front, reversement, profil, prestataire, bailleur, pistes]
---

## Objectif utilisateur

Le bailleur ou le prestataire payé par plusieurs agences sait laquelle a vérifié son compte, laquelle attend encore, et peut envoyer le RIB à celle qui l'attend.

## Contexte

Réf : **P335.02** du fichier de pistes. La vérification vaut pour une seule agence, mais le titulaire lisait la dernière venue, de n'importe laquelle : « Vérifiée », et plus d'envoi du RIB, alors qu'une autre agence ne pouvait pas le payer. L'ADR-0039 est déjà amendé (2026-12-26, point 1).

## Décision du porteur

> au titulaire seul, la ressource rend pour chaque agence qui le paie (profil de bailleur actif, ou collaboration de prestataire active) son nom et « vérifiée » ou « en attente », sans l'auteur de la vérification ; l'écran ne dit « Vérifiée » seul que si toutes l'ont fait ; « Envoyer le RIB » et le point « À régler » restent tant qu'une de ces agences attend et qu'aucun RIB n'est envoyé ; une agence ne lit toujours que son propre état, et la règle de paiement ne change pas ; amendement d'ADR-0039 ; tests : A vérifie, B non → le titulaire lit les deux états et peut envoyer le RIB, B ne lit rien de A ; toutes vérifiées → « Vérifiée » ; une seule agence → l'affichage d'aujourd'hui ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `GET /api/me/payout-methods` et les réponses d'écriture du titulaire : clé neuve `agency_verifications` (`[{agency: {id, name}, status: verified|pending}]`), absente pour le personnel.
- Pour le titulaire, `verified`, `verified_at` et `verification_status` jugent toutes les agences qui le paient.

## Contraintes strictes (métier)

- L'auteur d'une vérification ne se rend jamais au titulaire (TCK-3583).
- Une agence ne lit rien de l'état chez une autre (VERIF-594 M-6).
- `PayoutService` et `PayoutMethodPolicy` ne changent pas.

## Delta à produire

- [x] `App\Services\Payout\AgencesPayeuses` : les agences qui paient un titulaire.
- [x] `PayoutMethodResource` : `agency_verifications` et l'état d'ensemble du titulaire.
- [x] L'écran des moyens de versement dit l'état agence par agence.
- [x] Textes `fr` et `en`, français en `wo`.
- [x] Tests : `PayoutMethodTest`, `PayoutMethodsSection.rib.tck-2864.test.tsx`.

## Critères d'acceptation

- [x] AC1 — A vérifie, B non : le titulaire lit les deux états et `to_confirm`, l'envoi du RIB est offert et accepté ; ensuite, `in_review`.
- [x] AC2 — Le personnel de B lit `verified: false` et rien de A.
- [x] AC3 — Toutes ont vérifié : « Vérifiée », sans liste.
- [x] AC4 — Une seule agence : l'affichage d'avant.
- [x] AC5 — Une collaboration en pause ou terminée, un profil de bailleur inactif ne comptent pas.

## Hors périmètre

- La règle de paiement, et le retrait d'une vérification (TCK-3583).
- L'état d'une agence suspendue ou fermée : elle compte tant que le lien avec elle est actif, comme la décision l'écrit.

## Notes d'implémentation

- **Hypothèse : l'espace `individual` dont le titulaire est le bailleur ne compte pas.** Son argent sort par la chaîne plateforme (ADR-0039 § 4), et lui-même ne peut pas vérifier sa destination (§ 6) : compté, il laisserait « en attente » pour toujours un hôte qui a aussi un bien en agence. Le prestataire d'un tel espace, lui, le voit compté : l'hôte le paie (§ 8).
- Sans aucune agence qui paie, une vérification quelconque suffit encore : c'est l'état d'avant.
- `sommaire.ts` n'a pas bougé : le point « À régler » lit `to_confirm`, que l'API rend désormais tant qu'une agence attend.
- Ablation API, un rouge chacune sur `PayoutMethodTest` : sans l'exclusion de l'espace individuel, collaborations non actives comptées, profils inactifs comptés, une seule vérification suffisante, clé rendue au personnel. Ablation du front (sans la liste) : 2 rouges sur 8.
