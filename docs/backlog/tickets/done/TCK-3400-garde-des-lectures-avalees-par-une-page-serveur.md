---
id: TCK-3400
title: "Une garde refuse une page serveur qui change une lecture en échec en « rien »"
status: done
phase: P1
family: technique
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-286--pages-serveur-qui-avalent-une-lecture-en-échec"
tags: [front, tests, garde, resilience, pistes]
---

## Objectif utilisateur

Empêcher le retour, page par page, du défaut corrigé par P286.01 à P286.10.

## Contexte

Réf : **P286.11** du fichier de pistes. La garde de P269.12 (TCK-3287) ne voit que les lectures React Query ; une page serveur n'en fait aucune.

## Delta à produire

- [x] Test de relevé statique `src/lib/__tests__/pages-serveur-chemin-d-erreur.test.ts` sur les `page.tsx` et `layout.tsx` serveur : `.catch(() => vide)`, `.ok ? … : vide`, `if (!x.ok) return vide`, bloc `catch` qui rend ou affecte un vide.
- [x] Chaque site relevé est rangé « sans danger » avec son motif, ou en dette sous un plafond qui ne peut que baisser (11).

## Critères d'acceptation

- [x] AC1 — Une forme avalée neuve rougit ; une valeur nommée passe.
- [x] AC2 — Une exception devenue inutile rougit.
- [x] AC3 — Aucun seuil existant n'est resserré.

## Hors périmètre

- La correction des onze sites en dette : cinq sont dans P286.12, qui attend le porteur ; les six autres sont lus dans le code, non mesurés.

## Reste à faire

retirer `CORRIGEES_AILLEURS` du test, une fois ce lot et TCK-3390 réunis sur `pre-dev`

## Notes d'implémentation

- Limite : une fonction de lecture hors de `page.tsx` et `layout.tsx` qui avale elle-même son échec n'est pas vue.
- `CORRIGEES_AILLEURS` admet le tunnel de réservation, présent ou absent : TCK-3390 l'a corrigé sur `pre-dev` pendant ce passage, dont la base est antérieure. La garde est verte sur les deux arbres.
- Ablation : le layout de P286.09 puis la page de P286.10 remis à leur version d'avant, la garde nomme chacun.
