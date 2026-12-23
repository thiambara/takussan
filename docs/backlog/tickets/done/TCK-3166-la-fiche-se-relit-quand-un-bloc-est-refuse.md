---
id: TCK-3166
title: "La fiche du client, du bailleur ou du bien se relit quand l'un de ses blocs est refusé"
status: done
phase: P2
family: front
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#16-crm--relation-client"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-262--écran-resté-ouvert-quand-le-droit-tombe-ou-que-la-relecture-échoue"
tags: [front, crm, biens, bailleurs, pistes]
---

## Objectif utilisateur

L'agent qui perd l'accès à une fiche ouverte voit l'écran de refus, au lieu de garder sous les yeux le nom, le
téléphone et les gestes d'une personne qui n'est plus la sienne.

## Contexte

Réf : **P262.07** du fichier de pistes, `validé` (V7).

Les trois fiches sont lues au serveur et passées en propriétés. Quand le droit tombe, seuls leurs blocs lus au
navigateur l'apprennent (403) ; le reste demeure jusqu'au rechargement. La fiche du bailleur n'a pas d'écran de
refus : son 403 tombe sur la frontière d'erreur.

## Décision du porteur

validé — sur les fiches du client, du bailleur et du bien, `router.refresh()` part une seule fois quand un bloc passe d'une lecture réussie à un 403 ; rien ne se relit au simple retour sur l'onglet ; si la fiche reste lisible, la saisie en cours est gardée, sinon l'écran de refus prend la place ; la fiche du bailleur reçoit le même écran de refus que celle du client ; reste : la fraîcheur d'une fiche modifiée par un collègue

## Contrat de données

Aucune lecture neuve ni changée.

## Direction UX / Artistique

L'état nu de la fiche client refusée, pour le bailleur : titre, phrase, bouton de retour à la liste.

## Contraintes strictes (métier)

- Aucune règle d'accès ne change.

## Delta à produire

- [x] Un composant sans rendu, monté par les trois fiches, qui relit la page au premier refus d'un bloc.
- [x] L'écran de refus de la fiche du bailleur, qui sort aussi la fiche des récents.
- [x] Textes `fr` et `en` ; en `wo`, le texte français, à traduire.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Un bloc lu, puis refusé (403) : une relecture de la page, une seule même si plusieurs blocs tombent ensemble.
- [x] AC2 — Ni une panne, ni un 404, ni un bloc refusé dès sa première lecture, ni une relecture réussie n'en font partir.
- [x] AC3 — La saisie en cours reste si la fiche est encore lisible.
- [x] AC4 — Les trois fiches le montent.
- [x] AC5 — 401 ou 403 sur la fiche du bailleur : l'écran de refus, et la fiche sort des récents ; une panne remonte toujours.

## Hypothèses

- « Une seule fois » vaut pour un même passage : un bloc relu avec succès, puis refusé de nouveau, relit la page.
- Toute lecture affichée compte, celles de la coque comprises (compteurs du menu) : une liste de clés par fiche
  oublierait le prochain bloc, et une relecture de trop ne coûte rien à la saisie.

## Reste à faire

la fraîcheur d'une fiche modifiée par un collègue

## Notes d'implémentation

- Avant correctif : 3 rouges sur le composant laissé vide, 2 sur la page du bailleur (401 et 403 levés au lieu
  d'être rendus).
- React Query garde `status: success` au départ d'une relecture : c'est là que se lit « ce bloc avait réussi », et
  non à l'arrivée de l'erreur, dont l'état ne le dit plus.
- La relecture vide les lectures en vol : c'est ce qui n'en laisse partir qu'une quand plusieurs blocs tombent.
- Sur la fiche du bien, le composant est dans `PropertyDetailTabs`, déjà client, et non dans la page.
- `FicheRefusee` porte l'écran commun au client et au bailleur ; celui du bien garde le sien.
- Ablations, chacune rouge : la nature du refus (3), les lectures en vol (1), la lecture réussie exigée (4), les
  relectures déjà parties à l'ouverture (1), le composant retiré des trois fiches (3).
