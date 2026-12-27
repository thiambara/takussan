---
id: TCK-3516
title: "Le fil du client se relit après chaque geste de sa fiche"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2093, TCK-2589]
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-298--geste-réussi-quune-page-rendue-au-serveur-ne-montre-pas"
tags: [front, crm, pistes]
---

## Objectif utilisateur

L'agent qui appelle, planifie ou change l'étape voit son geste dans le fil du client, sans recharger.

## Contexte

Réf : **P298.03** du fichier de pistes. TCK-2093 avait décidé que le journal se relit après une étape ou une tâche. TCK-2589 l'a remplacé par le fil, sous une autre clé, que ces gestes n'invalidaient pas ; il restait frais cinq minutes.

## Delta à produire

- [x] Le fil se relit après un contact enregistré, une visite planifiée ou confirmée, une étape changée, une tâche créée ou cochée, et la fiche modifiée.
- [x] Une clé commune à tous les fils, pour les gestes sur une visite, qui ne connaissent pas le client.

## Critères d'acceptation

- [x] Chacun de ces gestes, joué sur la fiche entière, provoque une seconde lecture du fil.
- [x] Un contact refusé ne relit pas le fil.

## Hors périmètre

- Les gestes faits sur la fiche de la visite (annuler, terminer, absent, reprogrammer) : le fil du client, s'il est encore frais, ne les montre pas au retour.
- La demande saisie depuis la fiche (« Saisir une demande »), que le fil raconte aussi : non citée par la piste.

## Notes d'implémentation

- `router.refresh()` ne relit jamais une requête du navigateur : un geste peut devoir relancer les deux lectures.
- `invalidate` reste un tableau pour la confirmation : `relireSurErreur` n'accepte pas une fonction. Une confirmation refusée relit donc aussi le fil.
- Avant le correctif, les six gestes étaient rouges, chacun par sa propre écriture (1 lecture au lieu de 2).
- `ModifierLaFiche.tck-2589.test.tsx` passe au harnais commun : la feuille a maintenant besoin du client de requêtes.
