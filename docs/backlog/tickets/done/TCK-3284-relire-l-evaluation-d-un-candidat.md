---
id: TCK-3284
title: "Le dialogue de la chaîne relit la dernière évaluation du candidat, même fermé puis rouvert"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#211-socle-ia"
  models:
    - "docs/models-spec.md#106-aievaluationrun-"
  adr:
    - "docs/adr/0076-le-socle-ia.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-274--console-ia-du-super-admin--réglage-évaluation-et-coût-face-à-ce-que-joue-la-passerelle"
tags: [back, front, ia, super-admin, pistes]
---

## Objectif utilisateur

Une évaluation peut durer trente minutes : on ferme le dialogue, on revient, le résultat ou l'état « en cours » est là, sans payer une seconde fois.

## Contexte

Réf : **P274.05** du fichier de pistes. L'identifiant de l'évaluation ne vivait que dans l'état du dialogue, et l'API ne rendait une évaluation que par lui. Retirer un maillon de secours effaçait aussi le résultat.

## Décision du porteur

> l'API rend la dernière évaluation d'un couple rôle et candidat, sous le même droit que l'évaluation, et le dialogue la relit à l'ouverture, avec sa date et son état, y compris en cours ; le résultat montré est celui que le refus d'affectation lit (`AiEvaluationRun::latestFor`), sans autre règle d'âge ; il ne s'efface que si le premier maillon change ; tests : évaluer, fermer, rouvrir → même résultat sans nouvel appel au modèle, secours retiré → résultat gardé

## Contraintes strictes (métier)

- Le résultat montré est celui que lit le refus d'affectation (`AiEvaluationRun::latestFor`), sans autre règle d'âge.
- Aucun appel au modèle à l'ouverture.

## Delta à produire

- [x] `GET admin/ai/evaluations/latest?role&provider&model`, sous `platform.ai.view` comme la lecture par identifiant.
- [x] `AiEvaluationRun::toShowFor()` : en cours, sinon la dernière terminée, sinon le dernier échec.
- [x] Le dialogue relit à l'ouverture, avec la date ; il n'oublie le résultat que si le modèle du premier maillon change.

## Critères d'acceptation

- [x] AC1 — Évaluer, fermer, rouvrir → même résultat, aucun nouvel appel au modèle.
- [x] AC2 — Rouvrir pendant l'évaluation → « en cours », second lancement bloqué.
- [x] AC3 — Secours retiré → résultat gardé.

## Hors périmètre

- Comparer le plafond de jetons du score : gardé par le porteur (P274.10).

## Notes d'implémentation

- Une évaluation relue n'exige pas de motif quand le premier maillon est déjà en place : l'API ne le rejuge pas, et régler ses secours resterait sinon bloqué.
- Une évaluation lancée depuis le dialogue y est suivie par son identifiant : si elle échoue, l'échec se voit, au lieu d'un ancien résultat.
- Un couple dont le fournisseur n'est plus sélectionnable se relit quand même : la requête n'exige que sa forme.
- Ablation : l'ancien dialogue rend rouges les trois tests du front ; sans la route, celui de l'API (404).
- Réparation de la PR (2026-12-23) : la garde de TCK-3287, arrivée par `pre-dev`, a relevé que l'échec de cette relecture se taisait : l'écran ressemblait à « jamais évalué ». Il rend maintenant `EchecDeLecture`, avec « Réessayer ». Ablation : sans ce bloc, le test du dialogue et la garde rougissent.
