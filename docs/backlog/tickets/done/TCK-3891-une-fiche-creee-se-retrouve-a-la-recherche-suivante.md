---
id: TCK-3891
title: "Un client ou un bien créé se retrouve à la recherche suivante"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
    - "docs/features.md#13-réservations-courte-durée--visites"
  adr:
    - "docs/adr/0150-une-ecriture-perime-ses-lectures-par-une-table-des-cles.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-323--page-relue-au-serveur-bloc-du-navigateur-resté-sur-létat-davant"
tags: [front, cache, pistes]
---

## Objectif utilisateur

L'agent qui n'a pas trouvé un client, crée sa fiche puis refait la même recherche le trouve : il ne crée pas la fiche deux fois et ne saisit pas la visite « sans fiche ».

## Contexte

Réf : **P323.04** du fichier de pistes. Une création ou une modification passe par une action serveur, qui ne relit que la page. Les choix de « Planifier une visite » et du bail, lus au navigateur, gardaient leur réponse d'avant cinq minutes.

## Contraintes strictes (métier)

- Les filtres et les droits de l'API ne changent pas : seule la lecture est refaite.
- Une création refusée ne relit rien.

## Delta à produire

- [x] Famille « client » dans la table des clés : recherches, journée, locataire d'un bail ; pour une fiche, ses blocs CRM et son fil.
- [x] Famille « bien » : ses recherches et le choix du bail s'ajoutent.
- [x] La création et la modification d'un client, la création rapide d'un locataire, l'assistant et le formulaire d'un bien passent par `useEcriture`.
- [x] La sonde de doublon quitte la famille `['customers']`.

## Critères d'acceptation

- [x] AC1 — Client créé : la même recherche de « Planifier une visite » le propose.
- [x] AC2 — Client créé : le formulaire de bail le propose comme locataire.
- [x] AC3 — Locataire créé depuis le bail : « Planifier une visite » le propose.
- [x] AC4 — Bien archivé : il n'est plus proposé, ni pour une visite ni pour un bail.
- [x] AC5 — Création refusée : aucune lecture refaite.

## Hors périmètre

- Les gestes d'étape et de référent, qui partent par `useMutation` : P323.07 et TCK-3897.
- La liste des clients rapprochés d'un bien après la modification d'un CLIENT : aucune clé ne relie les deux.

## Notes d'implémentation

- La sonde de doublon aurait relu ses résultats formulaire encore ouvert, et montré comme doublon la fiche qui vient d'être créée : d'où sa clé à part.
- `FicheDuClient.relecture` doublait `CustomerForm` par un bouton : la péremption vit maintenant dans le formulaire, le test monte donc le vrai.
- L'assistant relit la page une seule fois, à la fin (`relirePage: false` à chaque étape) : une navigation annule une relecture en attente.
- Ablation : les listes retirées de la table, les 5 cas de relecture rouges.
