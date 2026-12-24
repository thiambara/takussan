---
id: TCK-3443
title: "Rôles : l'écran dit qu'on ne pourra pas modifier le rôle qu'on crée"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#22-rôles--permissions"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-291--rôles-personnalisés-aux-capacités-dépareillées-face-à-léditeur-et-aux-écrans"
tags: [roles, capacites, front, pistes]
---

## Objectif utilisateur

L'administrateur qui peut créer un rôle sans pouvoir le modifier le sait avant de créer un rôle vide, et comprend pourquoi l'éditeur est en lecture seule.

## Contexte

Réf : **P291.07** du fichier de pistes. Le dialogue promettait « Vous pourrez ensuite cocher ses capacités. », puis l'éditeur s'ouvrait en lecture seule sans raison.

**Décision du porteur (déléguée)** : « l'écran dit la limite, sans rien fermer : pour qui n'a pas `roles.edit_custom`, le dialogue « Créer un rôle » remplace « Vous pourrez ensuite cocher ses capacités. » par « Partez des capacités d'un rôle existant : vous ne pourrez pas les modifier ensuite. » ; l'éditeur d'un rôle personnalisé ouvert en lecture seule dit « Ce rôle est en lecture seule pour vous : le changer demande la capacité « Modifier un rôle personnalisé ». » ; les deux textes ne s'affichent qu'une fois les capacités lues ; l'API ne change pas ; reste : exiger un rôle à copier de qui ne peut pas modifier les rôles »

## Contrat de données

- `GET /api/me/capabilities`, déjà lue par la console : aucune route neuve.

## Contraintes strictes (métier)

- L'API et les droits ne changent pas ; « Aucune capacité (partir de zéro) » reste offert.

## Delta d'implémentation

- [x] `AgencyRolesConsole` passe la limite, capacités lues, au dialogue et à l'éditeur.
- [x] Deux textes, en `fr`, `en`, et le texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Avec `roles.create_custom` seule, le dialogue et l'éditeur disent la limite.
- [x] AC2 — Avec `roles.edit_custom`, ni l'un ni l'autre ; un rôle système garde sa propre note.
- [x] AC3 — Lecture des capacités en cours ou en échec : aucun des deux textes.

## Reste à faire

- exiger un rôle à copier de qui ne peut pas modifier les rôles

## Notes d'implémentation

- La limite ne se déduit pas de `isLoading` : une lecture en échec rend aussi `can: false`. La console teste la présence des données.
- Ablation : limite jamais transmise → 1 rouge (dialogue et éditeur) ; limite dite sans attendre la lecture → 1 rouge (« capacités non lues »).
