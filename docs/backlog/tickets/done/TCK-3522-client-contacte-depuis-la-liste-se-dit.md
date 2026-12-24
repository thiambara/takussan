---
id: TCK-3522
title: "Un client contacté depuis la liste le dit sur sa ligne"
status: done
phase: P1
family: front
estimate: S
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: [TCK-2590, TCK-2890]
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-298--geste-réussi-quune-page-rendue-au-serveur-ne-montre-pas"
tags: [front, crm, pistes]
---

## Objectif utilisateur

L'agent qui passe sa liste d'appels voit qui il vient de contacter.

## Contexte

Réf : **P298.06** du fichier de pistes. Après un appel, la ligne disait toujours « 9 j sans contact ». Critère accordé : V7 (texte de la ligne).

## Décision du porteur (déléguée)

> liste des clients, téléphone et bureau : une fois l'envoi du contact réussi (appel ou WhatsApp), la ligne reste à sa place et « Relance en retard · N j sans contact » devient « Contacté aujourd’hui » (`en` : « Contacted today » ; `wo` : le texte français), sans rouge ni point ; seul le motif `no_contact` change, une tâche échue ou un compte rendu manquant garde son texte ; la mention tient jusqu'à la lecture suivante de la liste, qui dit alors ce que rend l'API ; ni relecture forcée, ni changement des comptes avant elle ; le bandeau « Relances prévues cette semaine » ne bouge pas quand une ligne en retard est marquée ; un envoi refusé laisse la ligne telle quelle, avec l'alerte actuelle ; aucun changement de l'API ; tests : contact réussi → « Contacté aujourd’hui », même rang, plus « sans contact », refusé → texte inchangé, tâche échue → texte inchangé, bandeau de la semaine à la même place ; reste : le pipeline, dont la ligne « À relancer » porte une tuile de jours de retard et « Reprendre contact »

## Hypothèses (mode sans humain)

- « Voir plus » ajoute des lignes sans relire celles déjà là : la mention tient. Toute nouvelle page servie (filtre, tri, vue, relecture après une visite planifiée) la retire.

## Delta à produire

- [x] Contact enregistré avec succès : la ligne, au téléphone et au bureau, remplace la relance « sans contact » par la mention décidée.
- [x] Une clé de texte dans les trois langues.

## Critères d'acceptation

- [x] Contact réussi : « Contacté aujourd’hui », même rang, plus « sans contact », ni rouge ni point ; ni relecture ni compte changé.
- [x] Envoi refusé : ligne inchangée, alerte actuelle.
- [x] Tâche échue ou compte rendu manquant : texte inchangé.
- [x] Le bandeau de la semaine reste à la même place.
- [x] Deux appels coup sur coup : les deux lignes sont marquées.

## Reste à faire

Le pipeline, dont la ligne « À relancer » porte une tuile de jours de retard et « Reprendre contact ».

## Hors périmètre

- Le retour par « Précédent » depuis la fiche : la page gardée par le navigateur peut redire « sans contact ».

## Notes d'implémentation

- Le succès passe par le hook, pas par `mutate` : un `onSuccess` donné à `mutate` ne part que pour le dernier geste, et le premier de deux appels rapides n'aurait pas été marqué.
- Le bandeau de la semaine se juge sur la lecture d'origine, la ligne marquée n'étant plus en retard.
- Ablations, chacune rouge sur son seul test : sans le motif, une tâche échue change de texte ; bandeau jugé sur la lecture affichée, il remonte ; sans la remise à zéro, la mention survit à la relecture.
