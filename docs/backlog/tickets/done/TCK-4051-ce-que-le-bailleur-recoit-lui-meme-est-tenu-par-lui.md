---
id: TCK-4051
title: "Ce que le bailleur reçoit lui-même est tenu par lui, et l'agence est au courant de ses gestes"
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
    - "docs/models-spec.md#15-leasepayment-"
    - "docs/models-spec.md#6-bookingpayment"
    - "docs/models-spec.md#107-payoutclawback-"
  adr:
    - "docs/adr/0159-l-argent-est-tenu-par-celui-qui-l-a-recu.md"
    - "docs/adr/0158-un-encaissement-saisi-par-erreur-s-annule-il-ne-se-rembourse-pas.md"
    - "docs/adr/0049-attribution-des-transactions-et-grand-livre-des-commissions.md"
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-351--gestes-du-bailleur-à-la-place-de-lagence-sur-son-bien-géré"
tags: [api, front, paiements, reversements, baux, reservations, notifications, migration, pistes]
---

## Objectif utilisateur

Un bailleur qui encaisse ou rembourse lui-même n'est pas payé deux fois ni repris à tort, et l'agence comme le bailleur apprennent les gestes l'un de l'autre.

## Contexte

Réf : **P351.01**, **P351.02**, **P351.03**, **P351.04**, **P351.05**, **P351.06**, **P351.07**, **P351.08**, **P351.09** du fichier de pistes. Rien n'écrivait qui avait reçu une somme : l'agence devait reverser un loyer, une caution ou un acompte qu'elle n'avait jamais eu en main. Et la plupart des gestes du bailleur sur un bien géré ne prévenaient personne à l'agence.

## Décision du porteur

> **P351.01** — ADR-0159, points 1 à 3, à livrer avant P351.02 à P351.04 : le règlement d'un loyer, de charges, d'une pénalité ou d'un acompte écrit qui a reçu la somme, l'agence par défaut, le bailleur quand c'est lui qui saisit et qu'il n'est pas du personnel de l'agence ; reçue par le bailleur, elle solde le payeur, reste au relevé sur une ligne « reçu par vous », n'entre dans aucune préparation ni aucun reversement, ne retient plus son compte par `payout_due`, ne compte pas dans l'encaissé de l'agence et n'attend aucun crédit bancaire ; la commission devient une reprise de son montant, part `commission`, imputée au reversement suivant par `PayoutClawbacks` ; encaissement annulé (ADR-0158) → la commission tombe, ou est rendue si elle était déjà retenue ; lignes déjà payées inchangées ; tests, par la route : loyer de 200 000 marqué payé par le bailleur → 0 à reverser, `POST /api/payouts` sans cette ligne, reprise de 20 000 au reversement suivant ; par l'agent → 180 000 comme aujourd'hui ; pénalité et acompte de même ; annulation avant et après la retenue ; textes en `fr` et `en`, texte français en `wo`
>
> **P351.02** — ADR-0159, point 4, après P351.01 : une caution marquée reçue par le bailleur est détenue par lui ; elle sort des cautions détenues par l'agence, au tableau de bord comme aux rapports ; lui seul en constate la restitution, avec la part retenue et son motif, sans `Payout` ni reprise, et le personnel de l'agence reçoit 422 ; l'avis au bailleur dit « vous la détenez », celui du locataire ne change pas ; son compte n'est plus retenu par un versement ; tests : caution de 400 000 reçue puis restituée par le bailleur → 0 détenu par l'agence, aucun `Payout` ; reçue par l'agence → inchangé ; textes en `fr` et `en`, texte français en `wo`
>
> **P351.03** — ADR-0159, point 5, après P351.01 : quand le bailleur enregistre le remboursement d'un acompte, la feuille demande qui rend l'argent ; lui → ni `Payout` constaté, ni reprise, et l'agence lui doit ce qu'elle a gardé, sur une ligne à elle du reversement suivant : l'acompte entier s'il n'était pas reversé, la commission seule s'il l'était, rien s'il l'avait reçu lui-même ; l'agence → comme aujourd'hui ; le personnel de l'agence est averti quand le bailleur rend la somme ; tests : 30 000 encaissés, 27 600 reversés, rendus par le bailleur → aucune reprise, 2 400 au reversement suivant ; non reversés → 30 000 dus ; rendus par l'agence → constaté et reprise de 27 600 ; textes en `fr` et `en`, texte français en `wo`
>
> **P351.04** — ADR-0159, point 6, après P351.01 : quand le bailleur marque reçu un loyer, une caution, une pénalité ou un acompte, un avis par cloche et e-mail, sans SMS, part à l'agent du bail, à défaut aux administrateurs actifs (`AdminsDeLAgence::membreSinonDestinataires`), et pour l'acompte aux personnes de `SuiveursDuPaiement`, moins l'auteur ; il dit la somme, le bien et « reçu par le bailleur » ; la ligne de la préparation le dit aussi ; rien quand le personnel encaisse, ce qui garde la décision de P320.01 ; tests : les quatre sommes par le bailleur → un avis à l'agent ; par l'agent → aucun ; textes en `fr` et `en`, texte français en `wo`
>
> **P351.05** — à l'acceptation et au refus d'une réservation, un avis par cloche et e-mail, sans SMS, aux personnes de `BookingStakeholders::for`, moins l'auteur et moins le client, dans les deux sens, bailleur vers agent et agent vers bailleur ; deux codes neufs, avec la référence, le bien et le motif codé du refus ; l'avis part du geste et non de `BookingClosed` ; rien de plus quand le client accepte une contre-offre, ni pour une candidature écartée par un bail ; aucun repli vers les administrateurs, comme l'annulation ; tests : bailleur qui confirme ou refuse → l'agent averti, lui non ; agent qui confirme ou refuse → le bailleur averti ; contre-offre et candidature écartée → aucun avis neuf ; textes en `fr` et `en`, texte français en `wo`
>
> **P351.06** — la règle de TCK-3747 vaut pour la révision du loyer et le renouvellement : l'agent du bail, à défaut les administrateurs actifs, jamais l'auteur, par cloche et e-mail, sous les réglages `lease_rent_reviewed` et `lease_renewed`, après la validation de la transaction ; révision : ancien loyer, nouveau loyer et date d'effet ; renouvellement : nouveau bail, dates, ancien et nouveau loyer ; renouvellement à signer → l'avis part à l'activation seulement ; tests : geste du bailleur → un avis à l'agent, et aux administrateurs sans agent ; geste de l'agent → aucun pour lui ; renouvellement `pending_signature` → rien avant l'activation ; textes en `fr` et `en`, texte français en `wo`
>
> **P351.07** — ADR-0049, amendement du 2026-12-26 : quand le bailleur crée un bail sur un bien de l'agence, les administrateurs actifs reçoivent un avis, le brouillon encore ouvert à la saisie de l'agent et de la commission ; après une activation par le bailleur, l'administrateur complète une seule fois `agent_id` et `commission_amount` quand les deux sont vides, et les lignes du grand livre naissent à ce moment ; une seconde saisie, ou un bail activé par le personnel → 422 `lease.commission_locked` ; tests : bail créé par le bailleur → un avis ; activé par lui puis complété → lignes écrites une fois ; complété deux fois → 422 ; agent ou bailleur → 403 ; textes en `fr` et `en`, texte français en `wo`
>
> **P351.08** — seulement quand l'auteur est le bailleur du bien, un avis par cloche et e-mail, sans SMS, aux personnes de `MaintenanceParticipants::principals`, moins l'auteur, sous le réglage `maintenance_status_changed` : « Le bailleur a confié l'intervention « … » à … » à l'assignation et au remplacement, « Le bailleur a retiré l'intervention « … » au prestataire » au retrait ; un seul avis par geste ; rien de neuf quand l'équipe assigne ou retire ; le devis reste tel que décidé dans TCK-3751 ; tests : les trois gestes du bailleur → un avis à l'équipe ; de l'équipe → aucun ; devis approuvé par le bailleur → aucun avis neuf ; textes en `fr` et `en`, texte français en `wo`
>
> **P351.09** — ADR-0158, amendement du 2026-12-26 : le bailleur ne reçoit plus l'avis du loyer ou de la caution qu'il marque payés, ni celui de l'acompte qu'il rembourse, `BookingPaymentRefunded` portant l'auteur, nul par le fournisseur, où l'avis part ; les avis du locataire et du client ne changent pas ; l'avis rectificatif d'un encaissement annulé va aussi au bailleur auteur de la saisie quand un autre l'annule ; tests : geste du bailleur → aucun avis pour lui ; de l'agent ou du fournisseur → l'avis part ; saisie du bailleur annulée par l'administrateur → un rectificatif au bailleur ; textes en `fr` et `en`, texte français en `wo`

## Décision du porteur (déléguée)

> Une caution est tenue par le bailleur seulement si toutes ses lignes encaissées ont été reçues par lui ; sinon l'agence la rend, comme avant (ADR-0159, amendement du 2026-12-27).
>
> Ce que l'agence doit au bailleur s'écrit dans `payout_credits`, pas en reprise négative.
>
> À la question « Qui rend l'argent ? », aucune réponse n'est proposée d'avance.
>
> « Activé par le bailleur » veut dire qu'il a envoyé le bail en signature ou enregistré le contrat papier. Les baux déjà actifs restent verrouillés, les renouvellements aussi. L'agent est facultatif, le montant exigé.
>
> L'avis « vous la détenez » se lit à l'écran : le bailleur n'est plus averti de son propre geste (P351.09).
>
> Les avis d'encaissement et de création de bail n'ont pas de réglage ; ceux des réservations suivent celui du suivi des réservations.
>
> L'avis de refus d'une réservation ne porte que le motif codé, jamais le message libre.

## Contraintes strictes (métier)

- ADR-0159, points 1 à 6 : l'agence est détentrice par défaut ; un bailleur qui est aussi du personnel saisit pour l'agence.
- Aucune reprise de données : les lignes déjà payées ne changent pas.
- ADR-0158, amendement : personne n'est averti de son propre geste.
- ADR-0049, amendement : la commission se complète une seule fois, par un administrateur.

## Delta à produire

- [x] Migrations `2026_12_27_351010`, `351020`, `351030` : `received_by_landlord` (échéances, pénalités, acomptes), `leases.deposit_retained_amount`, table `payout_credits`, `payouts.credit_amount`, `payout_clawbacks.source_payout_id` nullable, `leases.activated_by_landlord`.
- [x] `EncaissementDuBailleur` écrit qui a reçu la somme ; reversement, préparation, relevé, tableaux de bord, rapports, rapprochement et exports le lisent.
- [x] Commission d'une somme reçue par le bailleur : reprise de part `commission`, tombée ou rendue si l'encaissement est annulé.
- [x] `PayoutCredits` : ce que l'agence rend au bailleur, sur sa ligne du reversement suivant, qui peut n'avoir qu'elle.
- [x] Caution reçue par le bailleur : lui seul la rend, sans `Payout` ; 422 `deposit_refund.held_by_landlord` au personnel.
- [x] `POST /api/booking-payments/{id}/refund` : `returned_by` (`landlord` ou `agency`) exigé du bailleur ; aptitude `choose_refund_payer`.
- [x] Onze codes d'avis : encaissement et remboursement du bailleur, réservation acceptée ou refusée, révision, renouvellement, bail créé, prestataire affecté ou retiré, acompte annulé.
- [x] `PATCH /api/leases/{id}` : l'administrateur complète une fois `agent_id` et `commission_amount` d'un bail activé par le bailleur ; aptitude `complete_commission`.
- [x] Écrans : « Qui rend l'argent ? », « Reçu par vous » au relevé, crédit et sommes reçues par le bailleur dans la préparation, reprises de commission nommées, caution « vous la détenez », « Compléter la commission ».

## Critères d'acceptation

- [x] AC1 — Loyer de 200 000 marqué payé par le bailleur → 0 à reverser, commission de 20 000 retenue au reversement suivant, hors de l'encaissé de l'agence.
- [x] AC2 — Encaissement annulé → la commission tombe ; déjà retenue, elle est rendue.
- [x] AC3 — Caution de 400 000 reçue puis rendue par le bailleur → 0 détenu par l'agence, aucun `Payout` ; le personnel reçoit 422.
- [x] AC4 — Acompte de 30 000 rendu par le bailleur : 30 000 dus par l'agence s'il n'était pas reversé, 2 400 (sa commission) s'il l'était, rien s'il l'avait reçu lui-même.
- [x] AC5 — La feuille du bailleur n'envoie rien tant qu'il n'a pas dit qui rend l'argent ; au personnel, la question ne se pose pas.
- [x] AC6 — Chaque geste du bailleur prévient l'agence, et l'inverse ; aucun avis à l'auteur.
- [x] AC7 — Bail activé par le bailleur sans commission → l'administrateur la complète une fois, les lignes du grand livre naissent ; ensuite 422, et 403 pour l'agent ou le bailleur.

## Hors périmètre

- Reprise des lignes déjà payées.
- Doublons d'encaissement (ADR-0159, points 7 à 12) : P352.
- Indemnité de départ : P355.
