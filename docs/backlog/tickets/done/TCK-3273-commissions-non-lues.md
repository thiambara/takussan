---
id: TCK-3273
title: "Des commissions non lues ne valent plus « 0 F, rien n'est dû »"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-269--lectures-en-échec-rendues-comme-un-vide-ou-un-chargement"
tags: [front, commissions, erreurs, pistes]
---

## Objectif utilisateur

Ne lire aucun montant de commission que le serveur n'a pas rendu.

## Contexte

Réf : **P269.05** du fichier de pistes. `/api/commissions*` en 500 : « 0 F, rien n'est dû » à l'admin, « On vous doit 0 » à l'agent, « 0 commission due » dans « Solder ». Même défaut que P258.05.

## Delta à produire

- [x] Vues de l'admin et de l'agent, bureau et téléphone : chaque bloc dit son échec avec « Réessayer ».
- [x] « Solder » : ni compte, ni total, ni bouton de confirmation sans les commissions lues.

## Critères d'acceptation

- [x] AC1 — En 500, neuf rendus sans « 0 F », « rien n'est dû », « Aucun bail » ni « Aucun paiement reçu ».
- [x] AC2 — « Réessayer » rend le dû.

## Hors périmètre

- Aucun montant n'est calculé autrement.
- « Dernières payées », au téléphone, se tait si sa lecture échoue : elle n'affirme rien.

## Notes d'implémentation

- Pendant le chargement non plus, aucun « 0 F » : un squelette, ou « — ».
- Ablation : 10 rouges sur 10.
