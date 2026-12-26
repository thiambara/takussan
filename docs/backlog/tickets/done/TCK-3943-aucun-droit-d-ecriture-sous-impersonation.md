---
id: TCK-3943
title: "Sous impersonation, l'API ne déclare plus possible un geste qu'elle refuse"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3617]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-317"
tags: [full, impersonation, droits, pistes]
---

## Objectif utilisateur

L'opérateur qui consulte un compte ne remplit plus un geste que l'API lui refusera : le bouton n'est pas là.

## Contexte

Réf : P317.06. L'écriture est refusée par `EnforceImpersonationReadOnly`, que les droits rendus ne connaissaient pas.

## Décision du porteur

« sous impersonation, les droits d'écriture sont rendus faux au point commun où passe la suspension, avec une liste propre qui ne garde que les lectures (`download_contract`, `can_view_quote_pdf`, `can_view_journal`, `manage`, `feedback_customer`) : les boutons d'écriture ne s'affichent plus ; tests : fiche lue sous impersonation → aucun droit d'écriture vrai, lectures gardées ; hors impersonation → inchangé ; spec : ADR-0055, amendée par la session »

## Contraintes strictes (métier)

- La garde d'écriture (403 `impersonation.read_only`) ne change pas.
- Les gestes que la suspension laisse au tiers (préavis, annulation, paiement) sont faux ici : l'opérateur ne les a pas.
- `agency_suspension` ne dit que la suspension, jamais la session.

## Delta à produire

- [x] `DroitsSousSuspension` : `rendus`, `rendu`, `renduDansLAgence` et `signalement` lisent `ImpersonationContext` ; les lectures
  et les gestes laissés par la suspension sont deux listes.
- [x] `ChatView` : sous impersonation, la ligne qui explique un fil fermé (« votre bail pour ce logement a pris fin ») ne s'affiche pas.
- [x] Tests : `DroitsSousSuspensionTest`, `ChatView.lecture-seule.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Bail, bien, intervention, réservation et visite lus sous impersonation : aucun droit d'écriture vrai, aucune cible de
  transition, les lectures nommées restent vraies.
- [x] AC2 — Le compte lui-même lit les mêmes droits avant et pendant la session.
- [x] AC3 — Un droit rendu seul (réglages de bail, signalement d'une panne) est faux.
- [x] AC4 — Agence suspendue et session ouverte : les deux règles se cumulent, l'avis de suspension reste.

## Hors périmètre

- Les boutons que le front ouvre sur une capacité (`useCan`) et non sur un droit rendu avec l'objet : ils restent visibles.
- `can_message` de la fiche publique, qui ne passe pas par ce point commun.
- La messagerie garde son propre témoin (`useLectureSeule`) : la boîte et « Noter un engagement » n'ont pas de droit rendu.

## Notes d'implémentation

- Hypothèse : la phrase du fil n'est pas dans la décision, mais elle devenait fausse par l'effet du correctif. La ligne est retirée
  sans texte neuf : le bandeau de session dit déjà « Lecture seule ».
- La classe garde son nom : elle est citée par l'ADR-0048 et par la garde `DroitsRendusSousSuspensionTest`.
- Ablations, chacune rouge : la session ôtée de `rendus` ; des droits seuls ; du signalement ; les gestes de la suspension gardés ;
  la liste des lectures vidée. Côté front, la phrase était affichée avant le correctif.
