---
id: TCK-3554
title: "Le récapitulatif d'un renouvellement montre les conditions que le nouveau bail portera"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-3552]
blocks: []
spec_refs:
  features:
    - "docs/features.md#14-location-longue-durée-baux"
  models:
    - "docs/models-spec.md#14-lease-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-302--réponses-fabriquées-dans-les-tests-du-front-que-lapi-ne-rend-jamais"
tags: [front, baux, renouvellement, pistes]
---

## Objectif utilisateur

L'agent qui confirme un renouvellement lit les conditions que le nouveau bail portera vraiment.

## Contexte

Réf : **P302.02** du fichier de pistes, `validé (délégué)`. Critère accordé : V7. Un champ vidé n'est pas envoyé, et l'API reprend alors le texte du bail en cours ; le récapitulatif annonçait « — ». Les conditions particulières, reprises elles aussi, n'étaient nommées nulle part.

## Décision du porteur (déléguée)

> le récapitulatif du renouvellement dit ce que l'API enregistrera, dont la règle ne change pas : un champ « Conditions générales » laissé vide ou vidé montre le texte repris du bail en cours, non surligné, comme la pénalité et le délai de grâce ; seule une saisie non vide et différente est une modification ; si le bail a des conditions particulières, le récapitulatif les montre, reprises telles quelles, une seule fois et non barrées, sous le libellé existant « Conditions particulières » ; s'il n'en a pas, pas de ligne ; à livrer avec P302.01 ou après ; tests : bail tel que l'API le rend → champ prérempli et ligne non surlignée ; champ vidé → texte du bail en cours, non surligné, `terms` non envoyé ; texte changé → surligné et envoyé ; conditions particulières présentes → montrées, absentes → pas de ligne ; reste : modifier les conditions particulières au renouvellement, et pouvoir retirer un texte repris (un champ vidé que l'API distinguerait d'un champ absent)

## Reste à faire

> modifier les conditions particulières au renouvellement, et pouvoir retirer un texte repris (un champ vidé que l'API distinguerait d'un champ absent)

## Delta à produire

- [x] `LeaseRenewalDialog` : une saisie vide montre le texte repris, non surligné ; seule une saisie différente est surlignée et envoyée.
- [x] Les conditions particulières ont leur ligne, sans rien de barré ; pas de ligne sans elles.
- [x] Tests : `LeaseRenewalDialog.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Bail tel que l'API le rend : champ prérempli, ligne non surlignée.
- [x] AC2 — Champ vidé : texte du bail en cours, non surligné, `terms` non envoyé.
- [x] AC3 — Texte changé : surligné et envoyé.
- [x] AC4 — Conditions particulières présentes : montrées une fois ; absentes : pas de ligne.

## Hors périmètre

- La règle de l'API, inchangée.

## Notes d'implémentation

- Depuis TCK-3552 le champ est prérempli. Renvoyer un texte inchangé n'est pas neutre : un `<textarea>` rend « \n » pour « \r\n », et `LeaseRenewalService::changesSignedTerms` y lirait un terme signé renégocié, donc un avenant à signer. Un texte identique, retours à la ligne et espaces de bord mis à part, n'est donc pas envoyé.
- Ablation : sans le correctif, cinq tests rouges ; sans la seule normalisation, deux.
