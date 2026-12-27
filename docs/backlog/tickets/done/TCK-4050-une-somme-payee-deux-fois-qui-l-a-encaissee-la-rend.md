---
id: TCK-4050
title: "Une somme payée deux fois : qui l'a encaissée la rend, et chacun le lit"
status: done
phase: P1
family: full
estimate: L
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md"
  adr:
    - "docs/adr/0159-l-argent-est-tenu-par-celui-qui-l-a-recu.md"
    - "docs/adr/0048-effet-d-une-suspension-d-agence.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-352--doublons-dencaissement-en-ligne-face-à-ce-qui-compte-largent"
tags: [api, front, paiements, rapprochement, effacement, migration, pistes]
---

## Objectif utilisateur

Une personne qui paie deux fois est remboursée par celui qui a reçu l'argent, son loyer reste payé, et l'agence, la plateforme et le payeur lisent la même somme restante.

## Contexte

Réf : **P352.01**, **P352.02**, **P352.03**, **P352.04**, **P352.05**, **P352.06**, **P352.07** du fichier de pistes. Un doublon ne disait pas qui l'avait encaissé : l'agence était priée de rendre l'argent reçu par la plateforme. Son remboursement passait pour celui de la pénalité, son crédit au relevé pour celui du loyer, et l'effacement d'un compte le faisait oublier.

## Décision du porteur

> **P352.01** — ADR-0159, point 7, à livrer avant les autres pistes de l'angle : l'encaisseur d'un doublon se lit sur l'intégration de sa transaction, supprimées comprises ; encaissé par la plateforme → l'avis et la tâche vont à la console, l'agence lit « Le remboursement passe par Takussan », son constat manuel est refusé 422 sur l'échéance, l'acompte et la facture, et la console seule le constate ; encaissé par l'agence → comme aujourd'hui ; tests, pour les trois pièces : même doublon par l'une et l'autre intégration → deux destinataires, deux réponses du geste ; console → 200 ; textes en `fr` et `en`, texte français en `wo`
>
> **P352.02** — ADR-0159, points 8 et 9 : quand la transaction remboursée porte un doublon non rendu, la somme s'impute d'abord à ce doublon, puis à la pénalité, puis au loyer ; un doublon de pénalité rendu reçoit `refunded_at`, et ni `late_fee_refund_amount` ni la part du bailleur ne bougent ; les avis disent le trop-payé rendu, pas le loyer remboursé ; tests : 7 500 rendus → doublon éteint, part du bailleur inchangée, second constat refusé ; 157 500 rendus → doublon éteint, loyer remboursé, pénalité payée en espèces gardée ; pénalité payée une seule fois → inchangé ; textes en `fr` et `en`, texte français en `wo`
>
> **P352.03** — ADR-0159, point 10, après P352.01 : un doublon d'une transaction entière, loyer, pénalité payée seule, acompte ou facture, encaissé par l'intégration de l'agence, est un candidat à part au rapprochement, à son montant et à sa date, avec son propre état « rapproché », et reste à rembourser après ; l'écran l'affiche « payé en trop, à rembourser » ; deux candidats à égalité → aucune proposition, les deux nommés ; un doublon encaissé par la plateforme n'est jamais attendu ; tests : loyer par virement et doublon en ligne → chaque crédit se rapproche du sien ; doublon rapproché → loyer intact, doublon toujours à rendre ; doublon de la plateforme → aucun candidat ; textes en `fr` et `en`, texte français en `wo`
>
> **P352.04** — ADR-0159, points 10 et 11, après P352.01 et P352.03 : le crédit d'un doublon sur une échéance annulée se rapproche du doublon, et l'échéance annulée ne se propose ni ne se confirme plus ; un doublon rendu par l'agence ou par son intégration écrit un `Payout` constaté du montant rendu, que le débit du relevé retrouve ; rien pour un doublon encaissé par la plateforme ; aucun constaté pour les doublons déjà rendus ; tests : doublon crédité puis rendu → relevé `reconciled` sans ligne ignorée ; échéance annulée confirmée → 422 ; doublon de la plateforme rendu → aucun `Payout` ; textes en `fr` et `en`, texte français en `wo`
>
> **P352.05** — ADR-0048, dernier amendement du 2026-12-26, points 1 et 2, après P352.01 : un doublon non rendu que l'agence a encaissé, sur une échéance, un acompte ou une facture, retient l'effacement qui fermerait l'agence, le payeur et la somme nommés, à la demande de la personne comme à celle de la plateforme, agence `individual` comprise ; un doublon encaissé par la plateforme ne retient pas ; sans personnel actif, l'avis d'un doublon va à la plateforme ; tests : doublon en attente → obligation nommée ; rendu, ou encaissé par la plateforme → aucune ; il reste un autre administrateur → aucune ; agence fermée puis paiement → avis à la console ; textes en `fr` et `en`, texte français en `wo`
>
> **P352.06** — ADR-0048, dernier amendement du 2026-12-26, point 3 : le dialogue d'effacement annonce, au même endroit que les agences qui ferment, chaque somme encore à rendre au compte, doublons de loyer, de pénalité, d'acompte et de facture, et caution à rendre : « 150 000 F doivent encore vous être remboursés (bail X). Supprimer votre compte n'annule pas cette somme, mais vous ne pourrez plus la suivre ici. » ; aucune retenue, et le texte ne nomme pas qui doit ; tests : doublon ou caution en attente → la somme annoncée et la demande acceptée ; rendus → rien ; somme due à un autre → rien ; textes en `fr` et `en`, texte français en `wo`
>
> **P352.07** — ADR-0159, points 9 et 12 : 1) l'entrée du doublon garde la somme rendue et ne s'éteint qu'au montant entier, le reste à rendre étant affiché ; 2) la clôture de la plateforme ne prend pas de commission sur la part à rendre ; 3) un loyer payé deux fois ouvre une tâche, comme l'acompte et la facture, à la console s'il est encaissé par la plateforme (après P352.01), et le doublon rendu la ferme ; tests : 50 000 rendus sur 150 000 → 100 000 restants, puis éteint à 150 000 ; pénalité payée deux fois, taux à 2 % → commission de 3 000 et non 3 150 ; doublon de loyer → une tâche, une seule au webhook rejoué ; textes en `fr` et `en`, texte français en `wo`

## Décision du porteur (déléguée)

> Un remboursement partiel puis un second du MÊME montant ne se distinguent pas d'un webhook rejoué : le reste demeure affiché, et le geste manuel le ferme.
>
> Un doublon rendu reste proposable au rapprochement : son crédit est bien arrivé.
>
> L'avis d'une agence sans administrateur joignable ouvre la fiche de l'agence dans la console ; ce doublon n'entre pas dans la file « Trop-payés à rembourser », réservée à ce que la plateforme a encaissé.
>
> L'avis d'un doublon va aux administrateurs actifs et joignables ; l'administrateur principal sans profil actif ne le reçoit plus.
>
> Le payeur est prévenu quand le fournisseur rembourse, pas quand l'agence constate à la main ; le bailleur n'est pas prévenu, il n'a rien perdu.
>
> La tâche d'une échéance est rattachée à la fiche du locataire : un bail ne porte pas de tâche.
>
> Le chiffre « Trop-payés à rembourser » de la console ne paraît que s'il y en a, et ignore la période choisie.

## Contraintes strictes (métier)

- ADR-0159, points 7 à 12 ; ADR-0048, amendement du 2026-12-26 « une somme payée deux fois et pas encore rendue ».
- Aucune nouvelle table : l'entrée `metadata.gateway_duplicate_payment[]` porte tout, et son rang la désigne.
- `PayoutCalculator` n'est pas touché.

## Delta à produire

- [x] `DuplicatePayments` : `by_platform`, `integration_id`, `whole`, `refunded_amount` ; `totalARendre()`, `anyRefundPending(..., encaisseur)`, `penaliteEnDouble()`.
- [x] `PaymentGatewayService` et `LateFeeAloneCheckout` : l'entrée est écrite avec son encaisseur ; un remboursement partiel laisse le reste ; un seul `Payout` constaté par débit.
- [x] `ConstatDuDoublonRembourse` : l'agence constate les siens (422 `*.duplicate_refund_by_platform` sinon), `POST /api/admin/payments/duplicate-refunded` ceux de la plateforme, second facteur récent exigé.
- [x] Quatre avis : `payment.duplicate_platform`, `payment.duplicate_via_platform`, `payment.duplicate_agency_unstaffed`, `payment.duplicate_refunded`.
- [x] `LeaseDuplicateRefundTaskService` : une tâche par échéance, close au remboursement.
- [x] Console : motif `duplicate_refund` de « Paiements », file `duplicate_refunds` de l'accueil.
- [x] Rapprochement : `lease_payment_duplicate`, `booking_payment_duplicate`, `invoice_duplicate`, avec `part` = `duplicate:<rang>` ; une échéance annulée est refusée (422).
- [x] `PlatformPayoutService` : la pénalité payée deux fois sort du brut et de la commission.
- [x] Effacement : obligation `duplicate_refund_due` ; `GET /api/auth/me/deletion-request/sums-due` pour ce qui est dû au titulaire.
- [x] Migration `2026_12_27_352010` : les doublons déjà inscrits reçoivent leur encaisseur et leur somme ; `down()` ne retire que les clés ajoutées.
- [x] Écrans : échéancier du bail, réservation, facture, relevé bancaire, console des paiements et son accueil, dialogue de suppression du compte.

## Critères d'acceptation

- [x] AC1 — P352.01 — même doublon, intégration de la plateforme ou de l'agence, sur échéance, acompte et facture : deux destinataires, et le geste de l'agence rend 422 pour l'une, 200 pour l'autre.
- [x] AC2 — P352.02 — 7 500 rendus : doublon éteint, loyer payé, second constat refusé (409) ; 157 500 rendus : loyer remboursé, pénalité en espèces gardée.
- [x] AC3 — P352.03 — chaque crédit va au sien ; le doublon rapproché reste à rembourser ; doublon de la plateforme : aucun candidat ; égalité : aucune proposition, la recherche nomme les deux.
- [x] AC4 — P352.04 — doublon crédité puis rendu : relevé `reconciled` sans ligne ignorée ; échéance annulée refusée.
- [x] AC5 — P352.05 — l'obligation nomme le payeur et la somme, pour la personne comme pour la plateforme, espace individuel compris ; rendue, encaissée par la plateforme ou avec un autre administrateur : rien.
- [x] AC6 — P352.06 — chaque somme due est annoncée avec son bail, rien n'est retenu, l'agence n'est pas nommée.
- [x] AC7 — P352.07 — 50 000 sur 150 000 : reste 100 000, puis éteint ; pénalité payée deux fois à 2 % : 3 000 de commission ; une seule tâche, même au rejeu du webhook.

## Hors périmètre

- Le remboursement automatique par le fournisseur.
- Les agences sans administrateur : la console est prévenue, mais ne constate pas à leur place.
