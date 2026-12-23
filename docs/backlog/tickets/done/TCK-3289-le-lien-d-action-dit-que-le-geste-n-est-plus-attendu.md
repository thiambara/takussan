---
id: TCK-3289
title: "Un lien d'action dont le geste n'est plus attendu le dit à l'ouverture"
status: done
phase: P1
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#20-message-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-271--liens-porteurs-dont-lobjet-a-disparu"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
tags: [back, front, pont, liens-d-action, pistes]
---

## Objectif utilisateur

La personne qui ouvre un lien d'action pour un geste déjà fait ou annulé le lit tout de suite, au lieu d'appuyer sur un
bouton qui refuse.

## Contexte

Réf : **P271.02** du fichier de pistes. La lecture du lien ne regardait que la vie du lien et l'existence de l'objet : elle
rendait `state: open` pour une visite annulée ou déjà confirmée, une intervention annulée, un état des lieux déjà signé.
Règle : ADR-0132, second amendement du 2026-12-23.

## Décision du porteur (déléguée à la session)

la lecture du lien juge si le geste est encore attendu, pour un compte qui a toujours droit à l'objet : déjà fait ailleurs, annulé ou plus rien à signer → 200 `state: not_expected`, et la page le dit sans bouton ni demande de code ; le lien n'est pas consommé, et redevient `open` si le geste est de nouveau attendu ; message, en `fr` : « Ce geste n'est plus attendu : il a déjà été fait ou annulé. », en `en` : « This action is no longer expected: it has already been done or cancelled. », et le texte français en `wo` ; tests : visite annulée ou déjà confirmée, intervention annulée, état des lieux déjà signé → cet état sans bouton, geste attendu → inchangé ; spec : ADR-0132, amendée par la session ; reste : ce que lit un compte qui a perdu le droit sur l'objet (bien transféré ou supprimé, intervention réassignée) (V2, V3), au porteur

## Contrat de données

`GET /api/a/{jeton}` : `state` vaut `open` ou `not_expected`. Les autres clés ne changent pas.

## Contraintes strictes (métier)

- `not_expected` ne se dit qu'à un compte qui garde le droit de faire le geste. Pour les autres, la lecture ne change pas.
- La lecture ne consomme ni ne révoque le lien.

## Delta à produire

- [x] `GestesParLien::plusAttendu()`, lu par `ActionLinkController::show()` ; `ActionLink::ETAT_PLUS_ATTENDU`.
- [x] `GestesDeLaVisite::aLeDroitDeConfirmer()`, extrait de `peutConfirmer()`.
- [x] Page `/fil/a/{jeton}` : l'état sans bouton ni demande de code ; texte `fr`, `en`, et le français en `wo`.
- [x] Tests : `LienDActionTest`, `SignatureParLienTest`, `PageDuLienDAction.tck-2983.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Visite annulée, déjà confirmée ou faite ; intervention annulée, déjà acceptée ou rendue ; état des lieux déjà
  signé par la partie ou par tous, ou contesté → 200 `not_expected`, `used_at` nul.
- [x] AC2 — Visite redevenue à confirmer → `open`, et le geste passe.
- [x] AC3 — Droit perdu (réglage retiré, intervention réassignée) → lecture inchangée.
- [x] AC4 — La page affiche le message, aucun bouton, et n'envoie rien d'autre que la lecture.

## Reste à faire

ce que lit un compte qui a perdu le droit sur l'objet (bien transféré ou supprimé, intervention réassignée) (V2, V3), au porteur

## Hors périmètre

- Un bail supprimé : plus personne n'est partie à l'état des lieux au sens de `canSignAs`, donc la lecture y reste `open`,
  comme pour un droit perdu.

## Notes d'implémentation

- L'état des lieux **contesté** compte comme plus attendu : `roleASigner()` ne lit pas le statut, et rend un rôle à signer
  alors que la signature répond 409 `inventory.cannot_sign`. `roleASigner()` n'a pas été touché, car l'émission et le geste
  le lisent aussi.
- Ablations, toutes rouges : droit de la visite, droit de l'intervention, statut de l'état des lieux, rôle restant à signer,
  et branche `not_expected` de la page (3 rouges).
