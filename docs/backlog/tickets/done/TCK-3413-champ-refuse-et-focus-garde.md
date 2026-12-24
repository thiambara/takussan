---
id: TCK-3413
title: "Un refus désigne son champ, se dit une fois, et le bouton d'envoi garde le focus"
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
    - "docs/features.md#28-internationalisation--préférences"
  adr:
    - "docs/adr/0133-une-mesure-de-la-fenetre-et-le-mode-saisie-des-formulaires-plein-ecran.md"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-287--échecs-dits-par-un-toast-seul-pendant-quun-dialogue-ou-une-feuille-reste-ouvert"
tags: [front, erreurs, accessibilite, pistes, adr-0133]
---

## Objectif utilisateur

L'opérateur voit quel champ d'une dérogation est refusé ; au clavier, on réessaie sans perdre sa place.

## Contexte

Réf : **P287.09** du fichier de pistes. La clôture disait son échec deux fois, les dérogations ne désignaient pas le champ, et le bouton désactivé pendant l'envoi renvoyait le focus sur la page.

## Décision du porteur (déléguée)

> clore un abonnement : le toast d'erreur est retiré, la raison reste dans le dialogue, et une preuve de double authentification annulée reste sans message ; dérogations d'un abonnement : un 422 qui nomme un champ (commission ou l'un des trois quotas) se dit sous ce champ, relié à lui comme dans les feuilles d'invitation, et tout autre refus au-dessus du bouton, comme P287.03 ; dans les cinq surfaces (clôture, dérogations, invitation d'un prestataire, invitation d'un bailleur, retrait d'un bailleur), le bouton d'envoi garde le focus pendant l'envoi et après un refus, par `focusableWhenDisabled` posé seulement pendant l'envoi : il reste inerte, garde son aspect désactivé, et un formulaire incomplet garde son bouton désactivé comme aujourd'hui ; aucun texte neuf ; reste : porter le focus sur le premier champ refusé après un 422, à décider pour tous les formulaires à la fois

## Delta à produire

- [x] Clore un abonnement : plus de toast d'erreur ; la clé `closeFailed`, sans lecteur, est retirée des trois langues.
- [x] Dérogations : un 422 sur la commission ou un quota se dit sous son champ, relié à lui ; tout autre refus au-dessus du bouton.
- [x] Clôture, dérogations, deux feuilles d'invitation, retrait d'un bailleur : `focusableWhenDisabled` pendant l'envoi seulement ; `Button` y garde l'aspect désactivé.
- [x] Garde de TCK-3407 : plus aucun fichier en dette.

## Critères d'acceptation

- [x] AC1 — L'échec de la clôture se lit une fois ; une preuve annulée ne dit rien.
- [x] AC2 — Chacun des quatre champs décrit son erreur, qui s'efface quand on le corrige.
- [x] AC3 — Pendant l'envoi, le bouton est inerte, focalisé, `aria-disabled` et sans `disabled` ; un formulaire incomplet garde `disabled`.

## Hors périmètre

- Le bouton d'envoi des autres surfaces de TCK-3409 et TCK-3411.

## Reste à faire

- porter le focus sur le premier champ refusé après un 422, à décider pour tous les formulaires à la fois

## Notes d'implémentation

- jsdom garde le focus sur un bouton `disabled`, un navigateur non : le test juge donc l'attribut, pas le seul focus. Aucun navigateur n'a été rejoué ; la perte et son remède ont été mesurés au banc par le mesureur.
- `ConfirmActionDialog` ne se ferme plus pendant l'envoi : Échap y effaçait la saisie. Cela vaut pour tous ses gestes, dont « Annuler » était déjà inerte.
- Ablations : l'aspect désactivé retiré, 5 rouges ; `focusableWhenDisabled` retiré de `ConfirmActionDialog`, 1 ; les erreurs sans champ non dites, 1.
