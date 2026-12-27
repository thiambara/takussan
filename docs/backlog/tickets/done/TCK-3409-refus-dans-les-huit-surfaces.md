---
id: TCK-3409
title: "Huit dialogues et feuilles disent leur refus sur place, plus dans un toast"
status: done
phase: P1
family: bug
estimate: M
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

Qui essuie un refus le lit là où il agit, aussi longtemps que la surface reste ouverte.

## Contexte

Réf : **P287.03** du fichier de pistes. La raison n'était que dans un toast de cinq secondes, la surface restant ouverte sans trace de l'échec. ADR-0133 § 14.

## Décision du porteur (déléguée)

> une seule règle pour les huit surfaces : le refus se dit dans la surface, au-dessus de ses boutons, annoncé aux lecteurs d'écran, avec les textes d'aujourd'hui, sans toast d'erreur ; il s'efface au nouvel essai et à la fermeture, et la saisie est gardée ; les toasts de succès ne changent pas ; un 403 sur « Valider » un bien garde son toast, puisque la feuille se ferme ; un refus de pénalité réglée levé sans dialogue ouvert garde le sien ; la double authentification ne change pas, une preuve annulée reste sans message là où elle l'est déjà ; la suspension depuis la page Équipe, qui partage le dialogue, ne change pas ; les tests qui attendent le toast d'erreur sont repris

## Delta à produire

- [x] Inviter un bailleur, inviter un prestataire, retirer un bailleur, suspendre son accès, révoquer une demande de passage en pro, valider un bien, modifier les dérogations, passer outre un paiement en ligne : `RefusDansLaSurface` au-dessus des boutons, sans toast d'erreur.
- [x] `ConfirmSuspendDialog` : `refus` facultatif, la page Équipe ne le passe pas.
- [x] Tests qui voulaient le toast repris ; garde de TCK-3407 ramenée de 3 fichiers en dette à 1.

## Critères d'acceptation

- [x] AC1 — Dans chaque surface, la raison se lit une seule fois, avant le bouton, saisie gardée.
- [x] AC2 — Un nouvel essai et la fermeture l'effacent.
- [x] AC3 — Un 403 sur « Valider » un bien, et un refus de pénalité sans dialogue ouvert, gardent leur toast.

## Hors périmètre

- Le toast en double de la clôture d'un abonnement, l'erreur sous le champ d'une dérogation, le focus : P287.09.

## Notes d'implémentation

- Hypothèse : pendant l'envoi, Échap et le voile ne ferment plus ces surfaces. « Annuler » y était déjà inerte (sauf la feuille du bien et les dérogations, qui n'en ont pas), et fermée en vol, la surface aurait emporté le refus que le toast disait encore.
- L'envoi des dérogations vit dans l'enfant du dialogue : le panneau le lit par `useIsMutating`.
- Ablations, un rouge chacune : le dialogue du passage outre rendu au toast ; la fermeture en vol de nouveau permise (bailleur, suspension, dérogations, bien) ; l'effacement à la fermeture retiré (retrait). La même garde dans `PasserOutreDialog` n'est pas éprouvée : le hook y est simulé, sans état d'envoi.
