---
id: TCK-3401
title: "Une invitation refusée pour une raison sans champ la dit dans la feuille"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#18-maintenance--interventions"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-287--échecs-dits-par-un-toast-seul-pendant-quun-dialogue-ou-une-feuille-reste-ouvert"
tags: [front, invitations, erreurs, pistes, adr-0133]
---

## Objectif utilisateur

L'agence dont l'invitation est refusée sait pourquoi, même quand la raison ne vise aucun champ de la feuille.

## Contexte

Réf : **P287.01** du fichier de pistes. Un 422 rangeait ses erreurs par champ : celle d'une clé sans champ (l'intervention close entre-temps) n'était dite nulle part. ADR-0133 § 14.

## Delta à produire

- [x] Feuilles d'invitation d'un prestataire et d'un bailleur : toute erreur de validation dont la clé n'a pas de champ affiché se dit au-dessus des boutons.
- [x] Le refus s'efface au nouvel essai et à la fermeture, « Annuler » compris.
- [x] Un cas de test par feuille et par effacement.

## Critères d'acceptation

- [x] AC1 — Un 422 sous `metadata.from_maintenance_request_id` rend une alerte dans la feuille, avant le bouton, saisie gardée.
- [x] AC2 — Une erreur de champ reste sous son champ, une seule fois.
- [x] AC3 — Nouvel essai et fermeture effacent le refus.

## Hors périmètre

- Les autres refus de ces feuilles (403, 409, panne), encore dits par un toast : P287.03, qui attend le porteur.

## Notes d'implémentation

- La raison sociale n'a de champ que pour une société : les champs « affichés » se calculent au rendu.
- « Annuler » appelait le parent sans passer par la fermeture de la feuille : il ne vidait pas les erreurs.
- Un 422 sans aucun message de validation retombe sur la phrase générale de l'API, en toast ; il était muet aussi.
- Ablation : le bloc retiré, 4 rouges (prestataire) et 3 (bailleur) ; les deux effacements retirés (prestataire), 2 rouges.
