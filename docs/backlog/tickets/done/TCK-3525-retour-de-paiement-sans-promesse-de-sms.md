---
id: TCK-3525
title: "L'attente d'un paiement ne promet plus de SMS"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2650]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-297--phrases-qui-promettent-un-avis-ou-son-canal-face-à-ce-que-le-code-envoie"
tags: [front, paiements, pistes]
---

## Objectif utilisateur

Au retour de Wave ou d'Orange Money, le payeur lit ce qui va réellement se passer.

## Contexte

Réf : **P297.02** du fichier de pistes. L'écran promettait un SMS pour tout paiement en attente. Le locataire est prévenu, mais pas par SMS d'ordinaire ; pour une facture ou un acompte, rien ne part. Critère accordé : V7.

## Décision du porteur (déléguée)

> l'écran d'attente ne promet plus de SMS ; pour une échéance de bail (`lease-payments`), « Vous recevrez un SMS dès que c'est fait. » devient « Vous serez prévenu dès que c'est fait. » (`en` : « You will be notified as soon as it is. ») ; pour une facture ou un acompte, cette phrase devient « Il apparaîtra dans vos paiements dès que l'opérateur le confirme. » (`en` : « It will appear in your payments as soon as the operator confirms it. ») ; `wo` : le texte français ; le reste de l'écran ne change pas, avec ou sans fournisseur et montant ; aucun changement de l'API ni des envois ; tests : la phrase rendue pour chacun des trois types, et le mot SMS dans aucune ; reste : prévenir le payeur d'une facture ou d'un acompte (angle 320), et l'envoi d'un SMS au payeur d'un loyer

## Delta à produire

- [x] La phrase d'attente dépend de l'objet payé, avec ou sans fournisseur et montant, dans les trois langues.

## Critères d'acceptation

- [x] Loyer : « Vous serez prévenu dès que c'est fait. »
- [x] Facture ou acompte : « Il apparaîtra dans vos paiements dès que l'opérateur le confirme. »
- [x] Le mot SMS n'apparaît pour aucun des trois types.

## Reste à faire

Prévenir le payeur d'une facture ou d'un acompte (angle 320), et l'envoi d'un SMS au payeur d'un loyer.

## Notes d'implémentation

- Un `select` ICU dans les deux textes, comme `detail.loyerDe`, plutôt que deux clés de plus.
- Ablation : la phrase du loyer servie à tous, les cas de l'acompte et de la facture rougissent, eux seuls.
