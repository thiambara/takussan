---
id: TCK-3504
title: "Le rôle de l'agence et le garant gardent la saisie, et la garde voit toute branche d'erreur qui en remplace une"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
    - "docs/features.md#110-documents--contrats"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-284--écran-démonté-par-la-lecture-dont-il-dépend"
tags: [front, resilience, saisie, garde, pistes]
---

## Objectif utilisateur

L'administrateur qui renomme un rôle, et l'agent qui corrige un garant, gardent ce qu'ils ont tapé quand la lecture de
l'écran se refait et échoue.

## Contexte

Réf : **P284.11** du fichier de pistes. La règle est écrite par TCK-3160 (`erreurRemplaceLEcran`). Sa garde ne lisait que les
fichiers nommés « fiche » ou « détail », et une seule écriture de la branche.

## Décision du porteur

> d'abord les deux formulaires, par `erreurRemplaceLEcran` (rôle de l'agence et garant), avec un test de saisie gardée chacun ; puis, une fois livrées les pistes P284 encore ouvertes, la garde s'étend à toute branche d'erreur qui remplace un contenu portant un champ ou un dialogue, avec une liste d'exceptions nommées qui ne fait que rétrécir ; la garde est un test de `takussan-web/src/lib/__tests__`, que l'implémenteur peut modifier pour cette piste

## Contrat de données

Aucun changement d'API.

## Contraintes strictes (métier)

- Une panne garde la dernière réponse ; un refus (403) ou une absence (404) la remplace (TCK-3160).
- La liste d'exceptions ne fait que rétrécir.

## Delta à produire

- [x] L'éditeur des rôles de l'agence et la modification d'un garant jugent par `erreurRemplaceLEcran`.
- [x] La garde relève toute branche d'erreur qui remplace un champ ou un dialogue, à toute profondeur de composant.

## Critères d'acceptation

- [x] AC1 — Rôle et garant : une relecture en 503 garde la saisie, un 403 remplace l'écran.
- [x] AC2 — Une branche neuve fait rougir la garde, une exception corrigée aussi.
- [x] AC3 — Six écrans déjà corrigés, rendus à leur ancienne forme, sont relevés.

## Hors périmètre

- Les 32 exceptions relevées : aucune n'a été jouée. Certaines ne perdent rien (filtre, dialogue fermé).

## Notes d'implémentation

- Ablation : avant correctif, les deux tests neufs rougissent à la vérification qui suit le 503. Les 38 autres sont verts.
- La garde remplace celle de TCK-3160 : ses trois exceptions sont dans la nouvelle liste, et les écrans qu'elle gardait
  y sont relevés dès qu'on leur rend `isError`.
- Le relevé ne voit pas une erreur rangée dans l'état d'un hook d'un autre fichier, ni un composant reçu en prop.
