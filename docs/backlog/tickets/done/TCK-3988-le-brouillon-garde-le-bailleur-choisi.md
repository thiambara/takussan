---
id: TCK-3988
title: "Un brouillon d'annonce repris garde le bailleur choisi, ou dit qu'il ne peut plus l'être"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-997, TCK-1000]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-344--brouillons-gardés-longtemps-dont-les-choix-ne-valent-plus"
tags: [front, publication, properties, pistes]
---

## Objectif utilisateur

L'agent qui a choisi un bailleur, quitté l'assistant puis repris son brouillon publie le bien au nom de ce bailleur, et non au sien.

## Contexte

Réf : **P344.01** du fichier de pistes. Le choix vivait dans l'état du composant : le brouillon ne recevait que les valeurs du formulaire. À la reprise, « Publier » partait sans `owner_id`, et le bien, avec ses loyers, naissait au nom de l'agent.

## Décision du porteur

le brouillon d'annonce garde l'identifiant du bailleur désigné, ou du profil invité, avec l'agence où il a été choisi, et rien d'autre de lui ; à la reprise, il est reposé s'il figure encore dans la liste des bailleurs de cette agence ; sinon (suspendu, parti, autre agence), l'assistant rouvre à l'étape 1 et le dit, sans rien envoyer entre-temps ; si la liste n'a pas pu être lue, le choix est gardé et l'API juge ; la dernière étape rappelle au nom de qui le bien sera publié ; tests : choisir, quitter, reprendre, publier → `owner_id` envoyé ; bailleur invité → `pending_owner_profile_id` envoyé ; bailleur suspendu entre-temps → étape 1 et phrase affichée ; brouillon ancien, sans cette clé → comme aujourd'hui ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- [x] Le choix s'écrit au brouillon dès qu'il est fait, sous `titulaire`, à part des valeurs du formulaire : `{ agence, owner_id }` ou `{ agence, pending_owner_profile_id }`, jamais un nom.
- [x] À la reprise, il est jugé avant que l'assistant s'affiche ; perdu, l'étape 1 rouvre et le dit jusqu'à « Continuer ».
- [x] Liste ou agence illisible : le choix est gardé, sans numéro à l'écran ; la liste lue ensuite le rejuge.
- [x] La dernière étape dit au nom de qui le bien sera publié, là où ce choix est offert.

## Critères d'acceptation

- [x] AC1 — choisir, quitter, reprendre, publier → `owner_id` ; bailleur invité → `pending_owner_profile_id`.
- [x] AC2 — bailleur suspendu, invitation retirée, autre agence, espace sans ce choix → étape 1, phrase affichée, rien d'envoyé.
- [x] AC3 — liste pas encore lue → aucun formulaire ; liste en échec → le choix part, l'API juge.
- [x] AC4 — brouillon sans cette clé → repris à son étape, sans `owner_id`, et la dernière étape dit « l'agence ».

## Hypothèses

- Un invité qui a accepté depuis figure parmi les bailleurs actifs sous le même profil : le bien part à son compte (`owner_id`). C'est ce que l'acceptation aurait fait d'un bien déjà lié.

## Hors périmètre

- L'API et ses règles de titulaire ne changent pas.

## Notes d'implémentation

- La reprise fait un `reset`, qui réécrit aussitôt le brouillon par l'abonnement du premier rendu : étape 1 et, sans correctif, aucun titulaire. Une reprise suivie d'un simple « Enregistrer et quitter » l'aurait donc perdu. L'écriture du titulaire passe après, et rétablit l'étape par la même occasion ; un brouillon **sans** bailleur, lui, est toujours réécrit à l'étape 1 (hors périmètre, signalé dans la PR).
- Hors ligne, TanStack suspend la lecture sans échouer : `paused` compte comme illisible, sinon l'écran d'attente ne finirait pas.
- Ablations : rien gardé au brouillon → 3 rouges ; aucun jugement avant l'affichage → 9 rouges ; pas d'écriture dès le choix → 3 rouges.
