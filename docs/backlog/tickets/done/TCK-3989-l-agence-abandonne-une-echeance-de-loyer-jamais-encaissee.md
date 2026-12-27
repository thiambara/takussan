---
id: TCK-3989
title: "L'agence abandonne une échéance de loyer jamais encaissée, sans noter un faux paiement"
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
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#15-leasepayment-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-345--effacement-décidé-par-la-plateforme-sur-un-compte-qui-ne-peut-plus-agir"
tags: [api, front, paiements, baux, notifications, pistes]
---

## Objectif utilisateur

L'agence renonce à un loyer qui ne sera jamais payé sans écrire un encaissement qui n'a pas eu lieu.

## Contexte

Réf : **P345.04** du fichier de pistes. Aucun geste ne fermait une échéance irrécouvrable : la dette d'un compte bloqué retenait son effacement sans fin, ou poussait à la noter payée, et elle entrait alors dans le reversement du bailleur. Décision d'architecture : ADR-0039, amendement du 2026-12-26.

## Décision du porteur

> l'agence peut abandonner une échéance de loyer jamais encaissée (`pending` ou `late`) : capacité `invoices.write_off`, second facteur, motif obligatoire, journal ; l'échéance passe annulée, sans encaissement ; elle ne compte plus comme due, ne se relance plus, ne porte plus de pénalité, ne se paie plus en ligne et n'entre dans aucun reversement ; le bailleur et le locataire en sont avertis ; un paiement en ligne déjà ouvert refuse le geste ; un paiement confirmé ensuite suit la règle d'aujourd'hui d'un paiement sur une échéance close ; amendement d'ADR-0039 ; tests : abandon → aucune obligation, aucun reversement, total dû baissé ; échéance `paid` ou `partially_paid` → refus ; agent sans la capacité → 403 ; sans motif → 422 ; reste : l'échéance payée en partie ; textes en `fr` et `en`, texte français en `wo`

## Reste à faire

l'échéance payée en partie ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Seul le personnel de l'agence du bail qui tient `invoices.write_off` ; ni le bailleur, ni le locataire, ni l'agent du rôle système.
- Rien d'encaissé ne s'abandonne : ni part de loyer, ni pénalité réglée.
- L'argent encaissé, la caution et les échéances voisines ne bougent pas.

## Delta à produire

- [x] `POST /api/lease-payments/{payment}/write-off` : `LeasePolicy::writeOffPayment`, motif obligatoire, second facteur (`ProtectedActions`).
- [x] `AbandonDEcheance` : sous verrou, l'échéance passe `cancelled`, la ligne de relevé proposée sur elle redevient libre, le geste entre au journal (`lease_payment_written_off`).
- [x] Avis `lease_payment.written_off` au locataire, même sans compte, et `lease_payment.written_off_landlord` au bailleur ; `AvisAuxPartiesDuBail` porte la règle de joignabilité, partagée avec l'avis de remboursement.
- [x] `abilities.write_off` sur chaque ligne de l'échéancier ; « Abandonner l'échéance » au menu de la ligne, dialogue avec motif.
- [x] Le refus d'effacement de la console nomme aussi ce geste.
- [x] Textes `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Échéance abandonnée → aucune obligation, aucun reversement, plus rien de dû ni à relancer.
- [x] AC2 — Échéance payée, payée en partie, annulée, à pénalité réglée, ou caution → 422 `lease_payment.cannot_write_off`.
- [x] AC3 — Agent sans la capacité, bailleur, locataire, administrateur d'une autre agence → 403, même sans motif.
- [x] AC4 — Sans motif → 422.
- [x] AC5 — Paiement en ligne ouvert → 409 `payment.checkout_in_progress`.
- [x] AC6 — Le locataire et le bailleur reçoivent leur avis.

## Hors périmètre

- La caution, une pénalité ou une régularisation saisie à la main : la décision ne nomme que l'échéance de loyer.
- Un bail sans agence : la décision réserve le geste à l'agence.

## Notes d'implémentation

- Hypothèse : une « échéance de loyer » comprend les charges appelées à côté du loyer (`LeaseService::SCHEDULED_PERIOD_TYPES`), comme à la sortie du locataire. Sinon elles retiendraient encore l'effacement.
- Aucun lecteur à changer : tous excluent déjà une échéance `cancelled`.
- Le message `lease_payment.cancelled` disait « annulée par un renouvellement » ; il ne donne plus de cause, en `fr` et `en`. Le texte `wo` existant n'est pas réécrit.
- Ablation (paiement ouvert, ligne de relevé, pénalité réglée retirés ensemble) : 5 rouges, au moins un par règle.
