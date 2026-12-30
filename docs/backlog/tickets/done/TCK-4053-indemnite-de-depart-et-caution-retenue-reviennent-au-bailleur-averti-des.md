---
id: TCK-4053
title: "Indemnité de départ et caution retenue reviennent au bailleur, averti des actes de l'agence sur son bail"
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
    - "docs/features.md#14-location-longue-durée-baux"
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#25-invoice-"
  adr:
    - "docs/adr/0039-les-sorties-d-argent.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-355--actes-faits-par-lagence-sur-le-bail-que-le-bailleur-napprend-pas"
tags: [api, front, baux, paiements, reversements, notifications, migration, pistes]
---

## Objectif utilisateur

Le bailleur reçoit l'indemnité de départ et la part retenue sur la caution, et apprend ce que l'agence fait sur son bail ; un préavis dont l'indemnité est abandonnée peut enfin se terminer.

## Contexte

Réf : **P355.01**, **P355.02**, **P355.03**, **P355.04**, **P355.05**, **P355.06**, **P355.07**, **P355.08** du fichier de pistes. Une indemnité payée et une caution retenue n'entraient dans aucun compte du bailleur. Annuler la facture d'indemnité laissait le bail en préavis pour toujours. Restitution de caution, activation sur papier, brouillon abandonné et ligne ajoutée à l'échéancier ne s'annonçaient pas.

## Décision du porteur

> **P355.01** — ADR-0039, dernier amendement du 2026-12-26, points 1 et 2 : la facture d'indemnité de départ anticipé payée entre au brut du bailleur, une seule fois, sur une ligne à elle du relevé, de la préparation et du reversement, au taux de commission du bail ; le bailleur est averti du règlement ; seules les factures payées après la mise en service y entrent, et une commande en lecture seule liste celles déjà payées pour que le porteur décide ; tests : 400 000 payés à 10 % → 360 000 net au relevé et à la préparation ; reversée → plus proposée ; reversement annulé → proposée de nouveau ; payée avant la mise en service → listée, pas reversée ; textes en `fr` et `en`, texte français en `wo`
>
> **P355.02** — ADR-0039, dernier amendement du 2026-12-26, point 3 : tant que le préavis n'est pas clos, la facture d'indemnité ne s'annule plus par la voie ordinaire, 422 qui nomme le geste à faire ; « Renoncer à l'indemnité », pour l'administrateur de l'agence, avec motif obligatoire et journal, annule la facture, tient l'indemnité pour remise et avertit le bailleur et le locataire ; la clôture passe alors à la date d'effet, et la caution se rend ; le geste débloque aussi un bail dont la facture était déjà annulée ; tests : renoncée, date passée → `terminated`, caution restituable ; encore due → `terminating` ; annulation ordinaire → 422 ; facture payée → 422 ; déjà annulée → débloquée ; agent, bailleur → 403 ; sans motif → 422 ; textes en `fr` et `en`, texte français en `wo`
>
> **P355.03** — à l'enregistrement d'une restitution de caution, un avis au bailleur par cloche et e-mail, sans SMS, sauf s'il en est l'auteur : montant rendu, montant retenu, motif et lien vers le bail, sans rien bloquer ; les textes du bailleur et du locataire disent « restitution enregistrée » tant que le versement n'est pas effectué ; versement annulé ou échoué → un avis rectificatif aux deux ; tests : restitution par l'agence → bailleur averti ; par lui → locataire seul ; annulée, échouée → les deux ; versement `awaiting_approval` → « enregistrée » ; textes en `fr` et `en`, texte français en `wo`
>
> **P355.04** — ADR-0039, dernier amendement du 2026-12-26, point 4 : la part retenue sur une caution détenue par l'agence revient au bailleur ; sa facture réglée, elle quitte les cautions détenues, au tableau de bord et aux rapports, et entre au relevé et au reversement sur une ligne à elle, une seule fois, sans commission ; les travaux payés par l'agence restent des frais refacturés ; tests : caution de 400 000, 100 000 rendus, 300 000 retenus et réglés → cautions détenues à 0, 300 000 au relevé et à la préparation ; reversée → plus proposée ; facture non réglée → encore détenue ; textes en `fr` et `en`, texte français en `wo`
>
> **P355.05** — à l'activation d'un bail par un contrat papier, un avis au bailleur par cloche et e-mail, sans SMS, sur le modèle de `lease.renewed_landlord` : référence, bien, dates, loyer et lien vers la fiche où se lit le contrat ; posé sur la seule voie papier, après le COMMIT ; rien s'il est l'auteur, rien par la voie en ligne, qui a déjà le sien ; tests : activé par l'agent → bailleur averti une fois ; par lui → locataire seul ; en ligne → aucun second avis ; textes en `fr` et `en`, texte français en `wo`
>
> **P355.06** — au nouvel envoi en signature d'un bail, la partie dont le compte avait signé une version précédente du contrat de ce bail reçoit une variante de l'avis, `lease.signature_requested_again`, à la place de `lease.signature_requested` ; mêmes canaux, même classement, mêmes réglages et même lien que lui ; titre « Bail à signer de nouveau : {référence} », corps « Un nouveau contrat remplace celui que vous aviez signé pour le bail {référence}, {bien}. Votre signature ne compte plus : relisez le contrat, puis signez-le de nouveau. », SMS « Takussan : le contrat du bail {référence} a été remplacé, il est à signer de nouveau. » ; l'autre partie, et le bailleur pour qui le personnel de l'agence avait signé, gardent l'avis actuel ; rien ne part au moment où le terme ou le garant change ; textes en `fr` et `en`, texte français en `wo` là où la parité le demande ; tests : signé, garant ajouté, renvoyé → la variante au signataire, l'avis actuel à l'autre ; premier envoi → l'avis actuel aux deux ; personne n'avait signé, renvoyé → l'avis actuel aux deux ; reste : la liste des termes modifiés dans l'avis, et un avis distinct au bailleur pour qui le personnel avait signé
>
> **P355.07** — à chaque ligne ajoutée à la main à l'échéancier, charges, régularisation ou pénalité, un avis au locataire qui a un compte, par cloche et e-mail, sans SMS : type de la ligne, montant, bien, et date si elle est donnée ; la note de l'agence n'est pas recopiée ; le bailleur reste au relevé ; tests : régularisation ajoutée par l'administrateur ou le bailleur → un avis au locataire, sans la note ; sans date → le texte ne l'annonce pas ; échéancier émis → l'avis actuel seul ; textes en `fr` et `en`, texte français en `wo`
>
> **P355.08** — quatre points : 1) l'avis d'un loyer abandonné dit aussi la pénalité abandonnée, au bailleur et au locataire ; 2) une pénalité réglée seule envoie aux deux un avis sur le modèle du loyer reçu, moins l'auteur ; 3) une pénalité appliquée reste sans avis au bailleur ; 4) un brouillon de bail abandonné par un autre prévient le bailleur s'il l'avait ouvert, l'auteur étant lu au journal ; tests : loyer de 200 000 et pénalité de 10 000 abandonnés → les deux sommes dites ; sans pénalité → l'avis actuel ; pénalité réglée par l'agent → les deux avertis ; brouillon du bailleur abandonné par l'agent → averti, ouvert par l'agent → non ; textes en `fr` et `en`, texte français en `wo`

## Décision du porteur (déléguée)

> La date de mise en service n'est écrite nulle part : une facture est marquée quand elle est réglée, donc les anciennes ne le sont pas. La même règle vaut pour les retenues sur caution réglées avant : elles restent détenues.
>
> « Renoncer à l'indemnité » suit la règle de l'échéance abandonnée : `invoices.write_off`, que l'administrateur détient seul par défaut et peut confier par un rôle personnalisé.
>
> Le motif n'est écrit qu'au journal ; il ne part ni au bailleur ni au locataire.
>
> Renoncer n'attend pas la fin d'un paiement en ligne ouvert, comme toute annulation de facture : un paiement tardif devient un doublon à rembourser.

## Contraintes strictes (métier)

- ADR-0039, dernier amendement du 2026-12-26 : une seule fois, sur une ligne à elle ; commission du bail pour l'indemnité, aucune pour la part retenue.
- Rien n'est repris d'office sur les factures déjà réglées.
- Aucun avis à l'auteur du geste ; aucun SMS au bailleur pour ces avis.

## Delta à produire

- [x] Migration `2026_12_27_355010` : `invoices.landlord_share`, taux figé et reversement preneur ; `leases.early_termination_penalty_waived_at`.
- [x] `FacturesDuBailleur` : marque la facture au règlement ; `PayoutCalculator`, préparation, relevé (écran, PDF, CSV), solde, reprises et cautions détenues la lisent.
- [x] `POST /api/payouts` accepte `invoice_ids` ; une facture reversée ne se remet plus à payer (422 `invoice.reopen_paid_out`).
- [x] `POST /api/leases/{id}/early-termination/waive-penalty` : motif, second facteur, journal, avis ; `abilities.waive_exit_penalty`.
- [x] L'annulation ordinaire de la facture d'indemnité pendant le préavis rend 422 `invoice.exit_penalty_in_notice`.
- [x] Douze codes d'avis, dont `lease.signature_requested_again`, `lease.activated_landlord`, `lease.deposit_refunded_landlord` et `lease.deposit_refund_reversed`.
- [x] `payouts:list-landlord-invoices`, en lecture seule, et l'action de déploiement qui la joue.
- [x] Écrans : « Renoncer à l'indemnité » au bandeau du préavis, lignes du relevé et du reversement, restitution « enregistrée » tant qu'elle n'est pas versée.

## Critères d'acceptation

- [x] AC1 — 400 000 payés à 10 % → 360 000 net au relevé et à la préparation ; reversée → plus proposée ; reversement annulé → proposée de nouveau ; payée avant → listée, pas reversée.
- [x] AC2 — Renoncée, date passée → `terminated`, caution restituable ; encore due → `terminating` ; annulation ordinaire → 422 ; payée → 422 ; déjà annulée → débloquée ; agent, bailleur → 403 ; sans motif → 422.
- [x] AC3 — Caution rendue par l'agence → bailleur averti ; par lui → locataire seul ; versement annulé ou échoué → les deux.
- [x] AC4 — Caution de 400 000, 100 000 rendus, 300 000 retenus et réglés → 0 détenu, 300 000 au relevé sans commission ; facture non réglée → encore détenue.
- [x] AC5 — Bail activé sur papier par l'agent → bailleur averti une fois ; par lui ou en ligne → aucun second avis.
- [x] AC6 — Bail renvoyé en signature → `lease.signature_requested_again` à qui avait signé la version précédente, l'avis habituel à l'autre.
- [x] AC7 — Régularisation ajoutée → un avis au locataire, sans la note ; sans date → aucune date dite.
- [x] AC8 — Loyer et pénalité abandonnés → les deux sommes ; pénalité réglée seule → les deux avertis ; brouillon du bailleur abandonné par l'agent → averti.

## Hors périmètre

- Reprise des indemnités et des retenues déjà réglées : le porteur décide sur la liste.
- Une pénalité de retard appliquée reste sans avis au bailleur.
