---
id: TCK-3756
title: "Un bail déjà commencé déclare ce qui était réglé avant Takussan, et son échéancier n'écrit que ce qui reste dû"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-324--bail-enregistré-ou-signé-après-son-début-vu-par-ce-qui-lit-ses-loyers-échus"
tags: [back, front, bail, echeancier, caution, reprise, pistes]
---

## Objectif utilisateur

L'agence qui enregistre un bail commencé depuis des mois dit ce qui était réglé. Le locataire à jour n'est pas dit débiteur, et le bailleur ne voit pas à reverser un argent déjà reçu.

## Contexte

Réf : **P324.01**, **P324.03**, **P324.04** et **P324.06** du fichier de pistes : une seule cause, l'activation écrivait tous les loyers depuis le début du bail, au loyer d'aujourd'hui, et la caution en attente. Règle : ADR-0152.

## Décision du porteur

P324.01

> à livrer en premier de l'angle : à l'activation d'un bail dont le début est passé, l'agence dit jusqu'à quel mois les loyers sont réglés (ou aucun) et si la caution est déjà versée ; aucune échéance ne s'écrit pour ces mois, les suivants s'écrivent comme aujourd'hui ; la caution déclarée versée est tenue pour détenue, restituable en fin de bail, hors encaissements et avis ; la déclaration est gardée sur le bail avec son auteur et sa date ; tests : bail de juin activé en décembre, réglé jusqu'à novembre → un seul loyer dû ; réglé jusqu'à aucun mois → les sept ; bail qui commence aujourd'hui ou plus tard → rien n'est demandé ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0152, écrite par la session

P324.03

> après P324.01 : un mois déclaré réglé avant Takussan n'entre ni dans la préparation d'un reversement, ni dans le solde du bailleur, ni dans l'inventaire de départ ; tests : bail repris réglé jusqu'à novembre → rien à reverser pour ces mois, dans les trois lectures ; spec : ADR-0152, écrite par la session

P324.04

> après P324.01 : la déclaration à l'activation règle tous les mois passés d'un coup et n'envoie aucun avis de loyer, ni au locataire ni au bailleur ; encaisser une échéance à la main garde son avis ; test : sept mois déclarés réglés → aucun avis ; spec : ADR-0152, écrite par la session

P324.06

> après P324.01 : aucun montant n'est écrit pour les mois déclarés réglés ; s'il reste un arriéré d'avant la reprise, l'activation demande le loyer d'alors, prérempli au loyer actuel, et les échéances de cet arriéré le portent ; tests : arriéré de deux mois à l'ancien loyer → deux échéances à ce montant, les suivantes au loyer actuel ; textes en `fr` et `en`, texte français en `wo` ; spec : ADR-0152, écrite par la session

## Contrat de données

- `POST /api/leases/{id}/signature-request` et `/activate` : `rent_settled_until` (`none` ou `AAAA-MM`), `deposit_settled` (booléen), `arrears_rent` (facultatif, > 0). Obligatoires pour un bail commencé avant aujourd'hui, ignorés sinon ; une réponse déjà donnée vaut au renvoi. Mois hors bornes : 422.
- Détail du bail : `settlement` (ce qui a été déclaré) et `settlement_question` (ce qui est demandé, ou `null`).
- `leases` : `rent_settled_until`, `deposit_settled`, `arrears_rent`, `settlement_declared_by_id`, `settlement_declared_at`.

## Contraintes strictes (métier)

- Un mois déclaré réglé n'a pas d'échéance : ni dû, ni encaissement, ni reversement, ni avis.
- La caution déclarée est détenue dès la signature, restituable, et hors encaissements.
- Une vente n'est pas interrogée ; un renouvellement ne l'est pas sur la caution, qui reste celle du bail d'origine.

## Delta à produire

- [x] `RepriseDuBail` porte la règle ; `LeaseService` écrit l'échéancier d'après elle.
- [x] Les lectures de la caution détenue (restitution, balance âgée, tableau de bord, export) comptent la caution déclarée.
- [x] La question sur le panneau de signature et à la création du bail ; la fiche dit ce qui a été déclaré.

## Critères d'acceptation

- [x] AC1 — Bail de juin activé en décembre, réglé jusqu'à novembre : un seul loyer dû ; aucun mois : les sept.
- [x] AC2 — Bail qui commence aujourd'hui ou plus tard : rien n'est demandé ; bail commencé sans réponse : 422.
- [x] AC3 — Mois déclarés réglés : rien à reverser dans la préparation, le solde et l'inventaire de départ ; aucun avis de loyer.
- [x] AC4 — Arriéré de deux mois à l'ancien loyer : deux échéances à ce montant, les suivantes au loyer actuel.
- [x] AC5 — Caution déclarée : aucune échéance, restituable, comptée détenue.

## Hors périmètre

- Les baux déjà activés : leur échéancier reste tel quel.
- `docs/models-spec.md` et `docs/features.md` : `/sync-specs`.
- L'activation par l'import ou par un renouvellement né actif ne pose pas la question : le renouvellement suit un bail déjà suivi par Takussan.

## Notes d'implémentation

- Ablations dans `LeaseService` : saut des mois réglés retiré → 5 rouges sur 15 ; caution et loyer d'alors retirés → 2 rouges.
- Une période trimestrielle ou annuelle entamée ne doit que ses mois restants, au jour de paiement du premier d'entre eux.
- La question part à l'envoi en signature : à la dernière signature, plus personne de l'agence n'est là pour répondre.
- Des tests existants portaient des débuts devenus passés avec le temps (1er décembre 2026) : ils répondent désormais à la question, ou visent une date lointaine.
