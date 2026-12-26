---
id: TCK-3809
title: "Une seule garde de sortie et un seul dialogue pour toute saisie non enregistrée"
status: done
phase: P1
family: bug
estimate: M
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

Quitter une saisie modifiée pose partout la même question, avec les mêmes mots.

## Contexte

Réf : **P331.09** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). Le dialogue de sortie était écrit trois fois, et la garde ne voyait que les liens.

## Décision du porteur

> ADR-0154, écrit par la session : garder la saisie d'abord, demander sinon, enregistrer avant un geste qui publie ; reste à livrer : une garde commune sous `src/hooks` qui expose « demander avant ce geste » en plus des liens, un seul dialogue de sortie (`DialogueDeSortie`) à la place des trois, et un test par éditeur modifiable qui change d'objet avec un champ modifié ; aucune ligne dans `takussan-web/CLAUDE.md`, qui attend le porteur

## Delta attendu

- [x] `hooks/useDemanderAvant.ts` (« demander avant ce geste ») et `hooks/useGardeDeSortie.ts` (le même, plus les liens qui quittent la page) remplacent `admin-agency/fiche/garde-de-sortie.tsx`.
- [x] `components/forms/DialogueDeSortie.tsx`, seul dialogue : la fiche du client et les modèles de notification abandonnent le leur.
- [x] Textes : ceux de la fiche de l'agence, déplacés tels quels dans `common.sortie` ; les clés des deux autres dialogues sont retirées.
- [x] Les modèles de notification préviennent aussi à la fermeture de la page.
- [x] Un test par écran gardé, et un recensement qui casse quand un écran prend la garde sans test ni dialogue.

## Critères d'acceptation

- [x] Un lien et un geste passent par la même demande : « Rester » garde la saisie, « Abandonner les modifications » la remet à l'enregistré puis fait le geste, une seule fois.
- [x] Fiche du client et modèles de notification : « Quitter sans enregistrer ? », avec le nombre de champs modifiés.
- [x] Un lien de section passe sans question ; sans modification, aucun dialogue.

## Reste à faire

les éditeurs qui changent d'objet sans garder ni demander, lus et non mesurés : le motif et la réponse de la modération de l'agence (`ModerationDetail.tsx`, `PropertyModerationDetail.tsx`), la demande d'intervention quand on change de bien (`MaintenanceNewLauncher.tsx`) et le formulaire d'alerte (`AlertList.tsx`) ; et la règle à écrire dans `takussan-web/CLAUDE.md`, qui attend le porteur

## Hors périmètre

- Aucune ligne dans `takussan-web/CLAUDE.md` : elle attend le porteur.
- « Annuler » de la fiche du client demande encore (décision 10a de TCK-2589), alors qu'ADR-0154 § 2 le ferait fermer directement : à trancher par le porteur.
- Le dialogue des modèles de notification ne nomme plus l'événement quitté ni celui qu'on ouvre : c'est le prix du texte unique.

## Notes d'implémentation

- Ablations, une par une, chacune rouge : clic rejoué sans laissez-passer ; `abandonner` jamais appelé (2 cas) ; modèle changé sans demander ; fiche du client fermée sans demander ; lien de section retenu.
- `useDemanderAvant` retient le geste dans un état : `abandonner`, lui, se lit au moment de la réponse, comme avant.
