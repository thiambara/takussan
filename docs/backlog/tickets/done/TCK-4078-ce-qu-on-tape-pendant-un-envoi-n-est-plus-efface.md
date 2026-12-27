---
id: TCK-4078
title: "Ce qu'on tape pendant un envoi n'est plus effacé"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-378--champs-modifiables-pendant-lenvoi-puis-vidés"
tags: [front, formulaires, crm, biens, agence, pistes]
---

## Objectif utilisateur

Un mot tapé pendant qu'un enregistrement est en route reste à l'écran, encore à enregistrer, ou ne peut pas être tapé.

## Contexte

Réf : **P378.01**, **P378.02**, **P378.03**, **P378.04**, **P378.05**, **P378.06**, **P378.07**, **P378.08** du fichier de pistes. Au succès, ces écrans vidaient, refermaient ou marquaient comme enregistré le champ entier, sans regarder s'il avait changé depuis l'envoi.

## Décision du porteur (déléguée)

> Lecture seule plutôt que désactivé pour les champs de texte isolés : le curseur y reste après un refus.
>
> Devis, signalement et contacts sur place : le bloc entier est inactif pendant l'envoi.

## Contraintes strictes (métier)

- Un champ ne se vide que s'il porte encore ce qui est parti (règle de P336.02).
- Un champ qui se ferme avec la réponse passe en lecture seule pendant l'envoi.

## Delta à produire

- [x] `retapesPendantLEnvoi` (`lib/saisie-relue.ts`) : fiche du bien et fiche de l'agence.
- [x] La fiche du bien reste ouverte si un champ a été retapé.
- [x] `FilDuClient`, `CustomerTasksPanel`, `PropertyCalendarPanel`, `ReglagesDeBail`, `notification-templates`, `ProfileContactSection`, `EditionDuMandat` : seul ce qui est parti s'efface.
- [x] Lecture seule ou contrôles inactifs pendant l'envoi : titre d'une tâche, étiquettes, demande, clôture, contestation et devis d'intervention, litige d'état des lieux, contacts sur place.

## Critères d'acceptation

- [x] AC1 — Titre du bien retapé pendant l'envoi → la page reste, et le second envoi ne porte que lui.
- [x] AC2 — Note, tâche, blocage ou calendrier suivant commencé pendant l'envoi → il reste ; rien retapé → le champ se vide.
- [x] AC3 — Modèle de notification quitté pendant son envoi → la saisie du modèle suivant reste.
- [x] AC4 — Formulaire qui se ferme avec la réponse → non modifiable pendant l'envoi (8 formulaires).

## Hors périmètre

- Formulaires qui quittent la page après une seule écriture (client, bail).
- Dialogues (TCK-4055) et messagerie (P336.02).
- Déjà sains : rôles d'agence, textes d'un lieu, étiquettes d'un client, coordonnées de publication.
