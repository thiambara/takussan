---
id: TCK-4105
title: "Accélérer le front : données dans la première réponse, dictionnaire hors du HTML, JavaScript à la demande"
status: done
phase: P2
family: technique
estimate: L
wave: null
created: 2027-01-02
updated: 2027-01-02
depends_on: []
blocks: []
spec_refs:
  features: []
  models: []
tags: [technique, performance, front]
---

## Contexte

Demande du porteur : améliorer les performances du front au maximum. Décision : [ADR-0178](../../../adr/0178-les-lectures-d-un-ecran-partent-pendant-le-rendu-du-serveur.md) ;
le dictionnaire hors du document : [ADR-0022](../../../adr/0022-le-dictionnaire-i18n-est-decoupe-par-groupe-de-routes.md), amendée le même jour.

Mesuré le 2027-01-02, téléphone lent simulé (1,6 Mbit/s, 150 ms, processeur ÷ 4, 390 px), API et données de démonstration en
local, une passe par page. « Rempli » : 70 % du texte final de l'écran est affiché. Les images de `images.unsplash.com` n'étaient
pas joignables.

| Écran de `/app` | Rempli avant | Rempli après | Appels à l'API du navigateur |
|---|---|---|---|
| Accueil d'une agence | 6,7 s | 1,8 s | 23 → 1 |
| Accueil d'un agent | 6,7 s | 1,6 s | 19 → 1 |
| Accueil d'un bailleur | 6,4 s | 1,7 s | 15 → 1 |
| Accueil d'un client | 5,9 s | 1,2 s | 11 → 1 |
| Biens | 3,9 s | 2,0 s | 11 → 0 |
| Baux | 7,7 s | 1,7 s | 15 → 0 |
| Clients | 2,4 s (95 % : 6,5 s) | 1,8 s | 11 → 0 |
| Messages | 6,5 s | 1,7 s (95 % : 5,9 s) | 11 → 1 |
| Finances | 7,3 s | 1,3 s | 15 → 0 |
| Visites | 7,1 s | 1,7 s (95 % : 5,7 s) | 16 → 2 |

Messages et Visites : les boutons des lignes viennent encore après l'hydratation.

| Page | JavaScript de départ | HTML |
|---|---|---|
| Accueil public | 453 → 395 Ko | 79 → 39 Ko |
| Recherche | 536 → 453 Ko | 92 → 52 Ko |
| Fiche d'un bien | 700 → 428 Ko | 75 → 28 Ko |
| Annuaire des agences | 456 → 367 Ko | 68 → 21 Ko |
| Connexion | 398 → 290 Ko | 33 → 12 Ko |
| Accueil d'une agence | 673 → 529 Ko | 127 → 33 Ko |

## Critères d'acceptation

Ce qui arrive :

- [x] AC1 — un écran de `/app` arrive avec ses données dans sa première réponse ; une API lente (plus de 2 s) ou en panne rend le squelette, et le navigateur lit comme avant.
- [x] AC2 — le navigateur ne redemande pas ce que la page a apporté, compteurs du menu compris.
- [x] AC3 — le dictionnaire de la langue n'est plus dans le HTML : un fichier à empreinte, gardé un an par le navigateur.
- [x] AC4 — les fichiers de `_next/static` partent en Brotli 11, compressés à la construction de l'image ; `smoke-web.sh` l'exige.
- [x] AC5 — les classes citées par les tests ne sont plus dans la feuille servie.

Ce qui attend un geste :

- [x] AC6 — zod et react-hook-form ne se chargent pas avec la coque, ni avec une fiche de bail, de client ou d'intervention, ni avec la messagerie.
- [x] AC7 — un calendrier se charge quand son champ s'approche ou s'ouvre ; la place du panneau ne change pas à son arrivée.
- [x] AC8 — l'accueil d'un espace ne charge que les blocs de son persona.

La connexion :

- [x] AC9 — les voies de connexion sont connues du serveur : la page ne remplace plus un formulaire par un autre après l'hydratation, et rien n'y bouge.
