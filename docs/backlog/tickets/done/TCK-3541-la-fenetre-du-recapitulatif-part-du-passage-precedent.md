---
id: TCK-3541
title: "Le récapitulatif des prospects reprend au passage précédent"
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
    - "docs/features.md#16-crm--relation-client"
  models:
    - "docs/models-spec.md#3-property"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-299--balayages-qui-jugent-une-ligne-sur-une-date-posée-trop-tôt"
tags: [back, crm, prospects, planificateur, pistes]
---

## Objectif utilisateur

L'agent apprend chaque bien qui correspond à ses prospects, même quand la tâche du matin a du retard ou a manqué un jour.

## Contexte

Réf : **P299.10** du fichier de pistes, `validé`. Critère accordé : V7 (jusqu'où rattraper). La fenêtre de 24 h partait de l'heure réelle du passage (TCK-591) : cinq minutes de file en plus suffisaient à perdre un bien.

## Décision du porteur (déléguée)

> la fenêtre du récapitulatif des prospects s'ouvre au début du dernier passage terminé sans erreur, gardé en cache ; 24 h à défaut de repère, trois jours au plus ; ni un second passage du même jour ni un passage en échec ne déplacent le repère ; aucune migration ; la date de P299.04 se lit dans la même fenêtre ; tests : passage retardé de dix minutes → bien annoncé une fois ; un jour sans passage → annoncé une fois ; second passage le même jour, bien arrivé entre les deux → annoncé le lendemain ; passage en échec → repère inchangé ; repère absent → 24 h

## Delta à produire

- [x] `SendProspectMatchDigest` garde en cache le début du dernier passage terminé sans erreur et ouvre la fenêtre à cette heure : 24 h à défaut, trois jours au plus.
- [x] Un second passage du même jour ne fait rien une fois le premier réussi.
- [x] Tests : `SendProspectMatchDigestTest`.

## Critères d'acceptation

- [x] AC1 — Passage retardé de dix minutes : le bien est annoncé une fois.
- [x] AC2 — Un jour sans passage : annoncé une fois ; au-delà de trois jours, il ne l'est plus.
- [x] AC3 — Second passage le même jour, bien arrivé entre les deux : annoncé le lendemain, une fois.
- [x] AC4 — Passage en échec : repère inchangé. Repère absent : 24 h.

## Hors périmètre

- `docs/features.md` § 1.6 dit « récapitulatif quotidien » et reste juste.

## Notes d'implémentation

- Le second passage du jour s'arrête au lieu de servir les agents que le premier n'avait pas servis : il leur aurait redonné les mêmes biens le lendemain, puisque le repère ne bouge pas.
- Un bien dont le rapprochement lève est journalisé et sauté, comme avant : le passage se termine, et le repère avance. Le retenir ferait renvoyer tous les autres biens le lendemain.
- Après un passage en échec à mi-chemin, un agent déjà servi peut revoir le lendemain un bien qu'il a reçu : c'est le prix d'un repère qui ne bouge pas.
- Ablation : repère jamais écrit, 4 rouges ; second passage non arrêté, 1 ; sans la borne de trois jours, 1.
