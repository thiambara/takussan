---
id: TCK-3925
title: "Sous impersonation, l'API ne rend plus aucun droit d'écriture"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-317--droits-rendus-par-lapi-face-aux-refus-posés-avant-la-policy"
tags: [full, impersonation, droits, pistes]
---

## Objectif utilisateur

L'opérateur qui consulte un compte ne remplit plus un geste que l'API refusera à l'envoi.

## Contexte

Réf : **P317.06**. `EnforceImpersonationReadOnly` refuse toute écriture ; les policies n'en savent rien, et les droits rendus suivaient les
policies. Seule la messagerie retirait ses gestes, par un témoin du navigateur.

## Décision du porteur

> sous impersonation, les droits d'écriture sont rendus faux au point commun où passe la suspension, avec une liste propre qui ne garde que les lectures (`download_contract`, `can_view_quote_pdf`, `can_view_journal`, `manage`, `feedback_customer`) : les boutons d'écriture ne s'affichent plus ; tests : fiche lue sous impersonation → aucun droit d'écriture vrai, lectures gardées ; hors impersonation → inchangé ; spec : ADR-0055, amendée par la session

## Contraintes strictes (métier)

- Le point commun est `App\Support\Security\DroitsSousSuspension` : aucun second mécanisme.
- La liste des lectures est propre à l'impersonation : celle de la suspension laisse des gestes au client et au locataire.
- Un droit faux ne doit pas s'expliquer à l'écran par une raison inexacte.

## Hypothèses

- Le bandeau de session dit déjà « lecture seule » : là où un droit faux affichait une autre raison, l'écran se tait, sans texte neuf.

## Critères d'acceptation

- [x] Bail, réservation, bien, visite et intervention lus sous impersonation : aucun droit d'écriture vrai, les cinq lectures gardées.
- [x] Le client lu sous impersonation ne garde ni `cancel` ni `pay`.
- [x] Les droits rendus seuls (`can_edit`, `can_edit_agency_settings`, `can_create`) sont faux.
- [x] Avec le jeton de la personne, pendant la session : droits inchangés.
- [x] Le fil n'annonce pas une fin de bail, ni les réglages de bail un défaut d'administration.

## Reste à faire

- Ce qui ne passe pas par le point commun n'a pas changé : `can_message` de la fiche publique d'un bien, et les gestes que l'écran décide
  sans lire un droit rendu (« Planifier une visite » d'un bien, sur le rôle).

## Notes d'implémentation

- `can_send_message` rendu faux faisait dire au fil « votre bail pour ce logement a pris fin » : d'où la correction du front dans ce ticket.
- Ablations : bloc sans impersonation → 2 rouges sur 3 ; liste de la suspension réutilisée → le client rouge ; droit seul et
  signalement → 1 rouge chacun ; front, les deux conditions retirées → 2 rouges sur 14.
