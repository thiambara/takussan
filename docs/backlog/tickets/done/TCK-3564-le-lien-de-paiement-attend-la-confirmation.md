---
id: TCK-3564
title: "Au retour d'un paiement non confirmé, le lien de paiement attend au lieu de redemander la somme"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#84-leasepaymentlink-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-302--réponses-fabriquées-dans-les-tests-du-front-que-lapi-ne-rend-jamais"
tags: [front, paiements, lien-public, pistes]
---

## Objectif utilisateur

Un locataire sans compte qui vient de payer n'est pas invité à payer une seconde fois pendant que l'opérateur confirme.

## Contexte

Réf : **P302.06** du fichier de pistes, `validé`. Critère accordé : V7. La page ne vérifiait qu'une fois au retour, puis réaffichait la somme et les boutons. `/app` traite ce cas depuis TCK-2650.

## Décision du porteur

> au retour `success` d'un paiement non confirmé (échéance toujours `pending` ou `late`), la page publique suit la règle de `/app` (TCK-2650) : titre « Paiement en cours de confirmation », texte « Nous attendons la confirmation de votre paiement. Vous pouvez fermer cette page. », relecture toutes les 15 s pendant 2 min, puis « Vérifier à nouveau » ; les boutons de paiement cèdent la place dès le début à un lien « Le paiement n'a pas abouti ? Réessayer », qui les rend ; aucune promesse d'être prévenu ; rien ne change côté API, ni la réutilisation du paiement ouvert pendant 30 minutes, ni la limite de 6 vérifications par minute ; tests : `verify` à `pending` ou `late` → l'attente, sans bouton de paiement ; puis `paid` → payé ; toujours en attente après 2 min → « Vérifier à nouveau » ; « Réessayer » → les boutons ; retour en échec ou sans retour → inchangé

## Reste à faire

> le lien de la pénalité seule, dont l'échéance est déjà `paid` et que la décision (`pending` ou `late`) ne nomme pas, garde la page d'avant au retour d'un paiement non confirmé

## Delta à produire

- [x] `PayLinkReception` : l'état d'attente, la relecture bornée, « Vérifier à nouveau », « Le paiement n'a pas abouti ? Réessayer ».
- [x] `lienPublic.paiement.attente` en `fr` et `en`, le texte français en `wo`.
- [x] Tests : `PayLinkReception.test.tsx`.

## Critères d'acceptation

- [x] AC1 — `verify` à `pending` ou `late` : l'attente, sans bouton de paiement ; puis `paid` : payé.
- [x] AC2 — Toujours en attente après 2 min : « Vérifier à nouveau », qui relit et relance 2 min.
- [x] AC3 — « Réessayer » rend la somme et les boutons, et arrête la relecture.
- [x] AC4 — Retour en échec ou sans retour : inchangé.
- [x] AC5 — Jamais plus de 6 vérifications par minute.

## Hors périmètre

- L'API, la réutilisation du paiement ouvert pendant 30 minutes, la limite de `pay-link-verify`.

## Notes d'implémentation

- L'attente retire aussi la somme et les moyens hors ligne, que « Réessayer » rend : les laisser aurait gardé l'invitation à payer deux fois.
- Une vérification en échec (429, réseau) attend la suivante ; seul un lien mort (404, 410) sort de l'attente.
- Ablation : cinq tests rouges sur le composant d'origine ; une relecture toutes les 5 s fait rougir la borne des 6 par minute.
