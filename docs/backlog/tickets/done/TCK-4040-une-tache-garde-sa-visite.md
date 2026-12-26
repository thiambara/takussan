---
id: TCK-4040
title: "La visite rouverte dit que sa relance est déjà posée, et ne la fait plus poser deux fois"
status: done
phase: P1
family: fullstack
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#13-réservations-courte-durée--visites"
  models:
    - "docs/models-spec.md#17-propertyvisit-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-350--gestes-faits-de-plusieurs-requêtes-coupés-au-milieu"
tags: [api, front, visites, taches, migration, pistes]
---

## Objectif utilisateur

L'agent qui rouvre le compte rendu d'une visite voit la relance déjà posée, avec sa date, au lieu d'un bouton qui en pose une seconde.

## Contexte

Réf : **P350.03** du fichier de pistes. « Relance prévue » ne vivait que dans l'état de l'écran, et la tâche ne gardait pas la visite dont elle était la suite : `from_visit_id` servait à l'autorisation, puis était jeté.

## Décision du porteur (déléguée)

> une tâche garde la visite dont elle est la suite : colonne `tasks.visit_id`, facultative, clé étrangère remise à nul si la visite est détruite, écrite par le serveur seul depuis `from_visit_id`, quand cette visite est bien celle du client cité et que l'auteur la lit ; les tâches déjà posées restent sans lien ; à l'ouverture du compte rendu, si une tâche encore ouverte porte cette visite, la ligne « Relancer » dit « Relance prévue » avec sa date à la place du bouton, et « Relance déjà posée », sans date ni lien, à qui ne lit pas cette tâche ; relance faite, annulée ou supprimée → le bouton revient ; une autre relance se pose toujours depuis la fiche du client ; qui lit une tâche ne change pas ; textes en `fr` et `en`, texte français en `wo` ; tests : relance créée, page rouverte → « Relance prévue » et sa date, aucune seconde tâche ; choix non enregistré après la tâche → de même ; tâche ouverte du même client pour autre chose ou pour une autre visite → le bouton reste ; relance d'un collègue non lisible → aucune date, ni à l'écran ni dans la réponse ; relance terminée ou supprimée → le bouton revient ; `from_visit_id` de la visite d'un autre client → aucun lien gardé ; `down()` joué

## Contraintes strictes (métier)

- Qui lit une tâche ne change pas (ADR-0138).
- Le lien est écrit par le serveur seul, à la création.

## Delta à produire

- [x] Migration `2026_12_26_404000` : `tasks.visit_id`, facultative, indexée, remise à nul avec la visite ; les tâches déjà posées restent sans lien.
- [x] `ClientCite::visite()` : la visite citée, si elle est celle du client et que l'auteur la lit ; `TaskController::store()` la garde.
- [x] `GET /api/property-visits/{visit}` : `follow_up_task`, `{due_at}` ou `null`, au lecteur du compte rendu, au détail seulement ; `due_at` nul pour qui ne lit pas la tâche (`RelanceDeLaVisite`).
- [x] « Et maintenant ? » : « Relance prévue » et sa date, ou « Relance déjà posée », à la place du bouton ; « Passer » n'en pose pas de seconde ; texte neuf `etMaintenant.suites.remind.dejaPosee`.
- [x] Un geste sur une tâche de client relit aussi le détail des visites (`relecturesDUneTache`).

## Critères d'acceptation

- [x] AC1 — Relance créée, page rouverte → « Relance prévue » et sa date, aucune seconde tâche ; de même quand le choix n'a pas été enregistré.
- [x] AC2 — Tâche du même client pour autre chose, ou pour une autre visite → le bouton reste.
- [x] AC3 — Relance d'un collègue non lisible → aucune date, ni à l'écran ni dans la réponse.
- [x] AC4 — Relance terminée, annulée ou supprimée → le bouton revient.
- [x] AC5 — `from_visit_id` de la visite d'un autre client, ou non lue → aucun lien.
- [x] AC6 — `down()` joué.

## Hors périmètre

- Une autre relance se pose depuis la fiche du client.
- `docs/models-spec.md` ne décrit pas encore `tasks.visit_id` : à reporter par `/sync-specs`.

## Notes d'implémentation

- Une date nulle se lit pareil pour une tâche non lue et pour une tâche sans échéance : l'écran dit « déjà posée » dans les deux cas, et la réponse ne distingue pas.
- Une relance lisible passe avant une relance non lue, même plus tardive.
- Ablation : lien, borne des statuts ouverts, lecture de la tâche, lecture de la visite, état du serveur à l'écran, garde de « Passer », relecture du détail, retirés un à un → rouge chacun.
