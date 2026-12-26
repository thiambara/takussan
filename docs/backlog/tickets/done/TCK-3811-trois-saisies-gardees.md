---
id: TCK-3811
title: "Modération, état des lieux sur le terrain, collecte du Radar : la saisie en cours se garde ou prévient"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-331--gestes-offerts-à-côté-dune-saisie-non-enregistrée"
tags: [front, saisie, pistes]
---

## Objectif utilisateur

Revenir à un dossier, fermer un onglet par erreur ou replier une ligne ne fait plus retaper ce qui était écrit.

## Contexte

Réf : **P331.10** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). Trois petites pertes, chacune mesurée au rendu.

## Décision du porteur (déléguée)

> modération : la précision tapée se garde par dossier, en mémoire de la page, et se retrouve quand on revient au dossier ; elle ne passe jamais à un autre dossier, elle s'oublie quand le dossier est décidé, seul ou en lot, et le motif codé reste commun comme aujourd'hui ; état des lieux sur le terrain : fermer ou recharger la page prévient aussi dès que les pièces diffèrent du dernier enregistrement réussi, en plus des photos en file, et ne prévient plus une fois tout enregistré ; collecte du Radar : une fois dépliés, les réglages d'un site restent montés et cachés quand on replie la ligne, la saisie est là quand on la déplie, et ils repartent de la valeur enregistrée quand celle-ci change, comme aujourd'hui ; aucun dialogue ni texte neuf, l'API ne change pas ; tests : précision tapée, « Suivant » (champ vide), « Précédent » → la précision est là ; dossier décidé → elle est oubliée ; texte d'un élément tapé → `beforeunload` est retenu, puis ne l'est plus après l'enregistrement, et reste retenu après un enregistrement refusé ; fréquence changée, ligne repliée puis dépliée → la fréquence tapée est là, sans écriture ; reste : un repère « modifié » sur la ligne repliée d'un site, l'avertissement de fermeture sur la modération et la collecte, et les liens internes qui quittent ces trois écrans et perdent la saisie

## Delta attendu

- [x] Modération : la précision vit dans `FileDeModeration`, par dossier ; un dossier décidé, seul ou en lot, l'oublie.
- [x] État des lieux : la fermeture prévient aussi quand les pièces diffèrent du dernier enregistrement réussi, par `useAvertissementDepart`.
- [x] Collecte : dépliés une fois, les réglages d'un site restent montés et cachés.

## Critères d'acceptation

- [x] Précision tapée, « Suivant » : champ vide ; « Précédent » : la précision est là.
- [x] Dossier décidé, seul ou en lot : elle est oubliée ; échoué dans le lot : elle reste.
- [x] Texte d'un élément tapé : `beforeunload` est retenu, le reste après un enregistrement refusé, ne l'est plus après un enregistrement réussi.
- [x] Fréquence changée, ligne repliée puis dépliée : la valeur tapée est là, sans écriture.

## Reste à faire

un repère « modifié » sur la ligne repliée d'un site, l'avertissement de fermeture sur la modération et la collecte, et les liens internes qui quittent ces trois écrans et perdent la saisie

## Hors périmètre

- Aucun dialogue ni texte neuf ; l'API ne change pas.

## Notes d'implémentation

- Ablations, une par une, chacune rouge : précision non oubliée à la décision, puis oubliée aussi pour l'échec du lot, puis partagée entre dossiers (2 cas) ; saisie ignorée par l'avertissement, référence avancée sur un refus, jamais avancée ; réglages démontés au repli.
- Le dernier enregistrement du terrain garde sa référence (`useRef`), que la file de photos compare hors du rendu, et gagne un état pour le rendu.
