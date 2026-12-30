---
id: TCK-3466
title: "Un guide ne se dit relu que daté de sa relecture"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3029]
blocks: []
spec_refs:
  features:
    - "docs/features.md#213-référencement--contenu-public"
  models: []
  adr:
    - "docs/adr/0141-le-referencement-de-reference-pages-de-lieu-indice-et-robots.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-280--guides-publics--ce-quils-disent-de-takussan-face-au-code"
tags: [front, guides, seo, pistes]
---

## Objectif utilisateur

Le lecteur d'un guide, et le moteur qui l'indexe, ne lisent « relu par … » que si une personne l'a relu.

## Contexte

Réf : **P280.03** du fichier de pistes. Les douze guides se disaient relus et signés, sur la page, aux moteurs, sur les cartes et l'image de partage, alors que leur relecture n'a pas eu lieu (TCK-3030, AC3). L'ADR-0141 § 5 est amendé et l'action de déploiement écrite (`docs/deploiement/actions/2026-12-24-relecture-des-guides.md`). Critère accordé : V7.

## Décision du porteur

> un champ d'en-tête facultatif `reviewedOn` (date), vide partout ; sans lui, ni « Relu par … », ni « Relecture signée », ni `reviewedBy` et `lastReviewed` au JSON-LD, ni « Relu » sur les cartes et la carte de partage ; « relu et signé » sort de l'introduction et de la description de `/guides` tant qu'un guide n'a pas sa date ; `lastReviewed` lit `reviewedOn`, pas `updated` ; la garde refuse un `updated` postérieur à `reviewedOn` ; les douze guides restent en ligne ; action de déploiement écrite par la session ; tests : guide sans date → aucune mention, avec date → toutes ; spec : ADR-0141 § 5, écrite ou amendée par la session

## Hypothèses (mode sans humain)

- `reviewedBy` reste exigé : il nomme le relecteur attendu, `reviewedOn` dit qu'il a relu.
- « Relu · <date> » (cartes) et « Relu par … · <date> » (image de partage) portent la date de la relecture ; sans elle, la date du texte seule.
- L'introduction et la description de `/guides` parlent de « chaque guide » : un seul guide sans date leur retire « relu et signé ».
- `/llms.txt` affirmait aussi « reviewed by a named person » : retiré, d'après l'amendement (« aucune page n'affirme une relecture qui n'a pas eu lieu »).

## Delta à produire

- [x] `contenu.ts` : `reviewedOn` facultatif, daté, identique dans les deux langues, jamais antérieur à `updated`.
- [x] Gabarit, JSON-LD, cartes, introduction et description de `/guides`, image de partage, `/llms.txt`.
- [x] Clés `indexDescriptionReviewed`, `leadReviewed`, `cardReviewed` (texte français en `wo`).
- [x] Tests : `garde-des-guides.test.ts`, `surface-des-guides.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Sans date, aucune surface ne parle de relecture ; avec elle, toutes.
- [x] AC2 — `lastReviewed` rend `reviewedOn`, `dateModified` rend `updated`.
- [x] AC3 — Un `updated` postérieur à `reviewedOn` est refusé, au build comme par la garde.
- [x] AC4 — Les douze guides restent en ligne, sans date.

## Hors périmètre

- La relecture elle-même (TCK-3030, AC3) ; le texte relu d'une page de lieu, publié par un autre mécanisme.

## Notes d'implémentation

- Rouge avant correctif : 8 cas. Ablation (signature et JSON-LD sans condition de date, garde `updated` retirée, « tous relus » forcé) : 5 rouges.
- Sans relecteur, la pastille d'initiales prend celles de la rédaction.
- La carte perd son pluriel ICU : « min » ne s'accorde pas.
