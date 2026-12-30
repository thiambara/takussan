---
id: TCK-3852
title: "L'accueil de l'agence montre tout ce qui attend sur un écran, le plus urgent d'abord"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: [TCK-3851]
blocks: []
spec_refs:
  features:
    - "docs/features.md#25-reporting--tableaux-de-bord"
  models:
    - "docs/models-spec.md#3-property"
tags: [front, design, fidelite, assemblee]
---

## Objectif utilisateur

L'administration d'une agence voit en ouvrant l'application tout ce qui attend, en commençant par l'argent en retard.

## Origine

Maquette « Assemblée » validée par le porteur le 2026-12-26. Plan : [`2026-12-26-trois-ecrans-assembles.md`](../../../plans/2026-12-26-trois-ecrans-assembles.md).

## Contrat de données

Aucun endpoint touché. Les nombres, les files et les droits sont ceux que l'accueil lit aujourd'hui.

## Direction UX

Maquette `nd-agence`, approche `e`, états `vide`, `neuve`, `long`. Un seul panneau « À faire », dans cet ordre : impayés, visites,
demandes, à valider, agence. Chaque rangée commence par son délai.

## Critères d'acceptation

- [x] AC1 — À 1280 × 900, le panneau « À faire » de la maquette, impayés compris, est entier au premier écran.
- [x] AC2 — Au téléphone, les impayés viennent en premier, avec leurs tranches.
- [x] AC3 — « Relancer tout » est le seul bouton plein de l'écran quand il y a des impayés ; sans impayé, la file suivante prend la tête.
- [x] AC4 — Un geste refusé ne laisse que « Voir » ; chargement, file en échec et « Tout est à jour » ont la forme du panneau.
- [x] AC5 — Les accueils des autres profils ne changent pas.

## Critères communs

- [x] Chaque ligne de l'inventaire de la maquette est cochée, ou l'écart est écrit dans ce ticket avec sa raison.
- [x] Les tests existants de l'écran restent verts ; un test qui décrit l'ancienne composition est adapté, jamais affaibli.
- [x] À 360, 390, 768, 1024, 1280 et 1440 : ni débordement horizontal, ni contrôle recouvert, cibles de 44 px au téléphone.
- [x] Contraste, focus visible, ordre de lecture et noms accessibles tenus ; textes en `fr` et `en`, texte français en `wo`.
- [x] Captures avant et après prises et comparées ; planche remise au porteur, chiffres dans la PR.

## Livré

Mesuré le 2026-12-26 dans Chrome contre une API simulée, mêmes données avant et après :

| | Avant | Après |
|---|---|---|
| Panneau « À faire » à 1280 × 900 (haut → bas) | 189 → 948, coupé par l'écran | 189 → 765, entier |
| Impayés à 1280 × 900 | 770 → 948, en dernier | 190 → 299, en tête |
| Bouton plein à 1280 | « Valider » | « Relancer tout » ; sans impayé, « Confirmer » |
| Impayés au téléphone (390 × 844) | en dernier, sans tranches | en premier, avec leurs tranches |
| Panneau à 1280, textes longs et toutes les files | 189 → 1250 | 189 → 1022 |

AC1 vaut à la souris pour l'agence de la maquette ; au doigt, à 1280, le panneau finit à 844. Avec les bandes KYC et invitations et des
textes longs, il dépasse l'écran.

AC5 : 32 captures (bailleur, hôte, agent, locataire, client, prestataire, à 390 et 1280) comparées au pixel ; 26 identiques, 6 à un écart
d'au plus 1/255 sur 51 pixels ou moins, qui change d'un passage à l'autre (lissage).

Neuf mutations du code (ordre, tête de file, attente des impayés, tranches, refus, second bouton plein, place de l'équipe, heure en tête, nom du
lien) font chacune rougir un test.

### Écarts à la maquette, et leur raison

- **Tant que les impayés se lisent, leur place est tenue et aucun bouton n'est plein** : le bouton plein ne saute pas d'une file à l'autre.
- **Une visite en tête dont l'heure est passée n'a pas de bouton plein** : il ne lui reste qu'« Autre créneau » (TCK-3763).
- **Au téléphone, le lien du bien à valider couvre toute la zone de texte**, pas le seul titre : la cible atteint 44 px.
- **Dans l'équipe, un nom long passe à la ligne** au lieu d'être coupé.
- **Un message de demande long reste coupé à deux lignes** ; « Voir » mène au texte entier.
- **En anglais, « See the 10 other … » devient « See 10 more … »** : le texte visible est contenu dans le nom accessible.
- **Le lien « Rapport » de « Ce mois », partagé avec les autres profils, gagne une cible invisible de 44 px** : rien ne change à l'œil.
- **Le bandeau de mise en service mesure 43 px au doigt sur un écran large** : composant partagé, inchangé.
