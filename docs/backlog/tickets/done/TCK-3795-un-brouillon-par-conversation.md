---
id: TCK-3795
title: "Messagerie : un brouillon par conversation, qui ne passe jamais à une autre"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#17-communication--messagerie"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-331--gestes-offerts-à-côté-dune-saisie-non-enregistrée"
tags: [front, saisie, pistes]
---

## Objectif utilisateur

Ce qu'un agent prépare dans une conversation y reste : ni son texte, ni sa pièce, ni sa note d'équipe ne partent dans une autre.

## Contexte

Réf : **P331.01** du fichier de pistes ; règle : [ADR-0154](../../../adr/0154-une-saisie-non-enregistree-ne-se-perd-pas-en-silence.md). Une note écrite en « Équipe » passait dans le fil suivant, interrupteur revenu à « Fil » : elle partait au client.

## Décision du porteur

> un brouillon par conversation, en mémoire de la page seulement, garde ensemble le texte, les mentions, la pièce, le brouillon du copilote et la destination ; changer de fil n'emporte rien, y revenir retrouve tout ; une note d'équipe retrouvée reste une note, avec les quatre signes de TCK-2968, et ne repart jamais sur « Fil » d'elle-même ; un envoi en cours ne vide que le brouillon de son propre fil ; recharger la page oublie les brouillons ; tests : texte, note et pièce préparés en A → rien en B, tout en A au retour, destination « Équipe » comprise ; envoi lancé en A, passage en B → la saisie de B reste

## Hypothèses (mode sans humain)

- Une destination « Équipe » sans texte ne se retient pas : la règle de TCK-2968 reste telle quelle dans ce cas, et son test aussi.
- Le widget flottant suit la même règle : ses brouillons survivent au retour à la liste, le temps de la page.
- Un autre compte connecté dans la même page repart de brouillons vides.

## Delta attendu

- [x] `composeur/brouillonsParFil.ts` : les brouillons, tenus par la page de messagerie et par le widget, au-dessus de `ChatView`.
- [x] `ChatView` : `FilOuvert` a une clé par fil ; texte, mentions, pièce, destination, brouillon du copilote, envoi en cours et échec se lisent dans le brouillon de son fil.

## Critères d'acceptation

- [x] Texte, note et pièce préparés en A : rien en B, tout en A au retour, « Équipe » et ses quatre signes compris.
- [x] Envoi lancé en A, passage en B : la saisie de B reste, celle de A est vidée.
- [x] Envoi refusé pendant qu'on lit B : l'échec se dit en A, pas en B.

## Hors périmètre

- Une note vocale en cours d'enregistrement : elle s'arrête au changement de fil, au lieu de suivre dans le fil suivant.

## Notes d'implémentation

- La clé par fil n'est pas un confort : sans elle, TanStack remplace les options d'une mutation en cours par celles du fil suivant, et le message envoyé en A se rangeait dans le cache de B.
- Le champ est contrôlé par le brouillon ; `react-hook-form` quitte le composeur, une seule source pour le texte. Un texte de plus de 4 000 caractères, que le formulaire retenait sans un mot, le dit maintenant (clé `validation` existante).
- Pendant un envoi, Entrée ne renvoie plus le même message.
- Ablation (un seul brouillon pour tous les fils, sans clé) : 6 rouges sur 10.
