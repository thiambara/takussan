---
id: TCK-3164
title: "La demande de contact qu'on n'a plus le droit de lire quitte l'écran"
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
tags: [front, crm, pistes]
---

## Objectif utilisateur

L'agent dont la demande ouverte a été confiée à un collègue l'apprend, au lieu d'appeler un client qui n'est plus
le sien.

## Contexte

Réf : **P262.05** du fichier de pistes, `validé (délégué)` (V7).

La boîte lisait la demande de `?ouverte=` sans regarder son erreur : après un 403 ou un 404, le numéro, le message et
les gestes restaient.

## Décision du porteur (déléguée)

validé (délégué) — quand la lecture de la demande ouverte (`?ouverte=`) rend 403 ou 404, l'état « Cette demande n'est plus dans votre boîte. » (« This request is no longer in your inbox. ») remplace la demande, au téléphone comme dans le panneau de droite au bureau, avec un bouton « Retour à la liste » (« Back to the list ») qui retire `?ouverte=` ; ni numéro, ni message, ni geste, ni raccourci clavier n'y restent, et aucune autre demande ne s'ouvre d'office à la place ; la demande sort du cache et des récents, et la liste est relue ; sur une panne, la demande déjà affichée reste

## Contrat de données

`GET /api/contact-leads/{id}` et la liste, inchangés.

## Direction UX / Artistique

L'état nu des écrans de `/app`, comme le fil dont l'accès est perdu (TCK-3108).

## Contraintes strictes (métier)

- Aucune règle d'accès ne change : l'API refusait déjà les gestes.

## Delta à produire

- [x] La demande de l'URL lue en un endroit, avec sa perte ; l'état qui la remplace.
- [x] La planification et la barre « Vous avez répondu ? » ouvertes pour elle se ferment aussi.
- [x] Textes `fr` et `en` ; en `wo`, le texte français, à traduire.
- [x] Tests : `ContactLeadsInbox.demande-perdue.test.tsx`.

## Critères d'acceptation

- [x] AC1 — 403 ou 404, au bureau et au téléphone : l'état, sans numéro, message, geste ni raccourci.
- [x] AC2 — Aucune autre demande ne s'ouvre, même le temps de la lecture.
- [x] AC3 — La demande sort du cache et des récents ; la liste est relue.
- [x] AC4 — « Retour à la liste » retire `?ouverte=` et garde le reste de l'URL.
- [x] AC5 — En 503, la demande affichée reste.

## Hypothèses

- Un lien `?ouverte=` vers une demande jamais lisible rend le même état : la lecture y répond 403 ou 404 aussi.
- Les quatre raccourcis se taisent, J et K compris : ils ouvriraient une autre demande depuis cet état.

## Hors périmètre

- La demande encore dans la liste gardée n'est pas relue à part : sa perte se voit à la relecture de la liste.
- La demande désignée par `?lead=` garde sa règle : elle disparaît sur toute erreur.

## Notes d'implémentation

- Avant correctif : 11 rouges sur 13.
- La demande ouverte d'un clic n'a jamais été lue à part. Quand elle sort de la liste, sa première lecture part
  sans rien en cache, et le bureau ouvrait la première ligne le temps de la réponse. La boîte garde donc la
  dernière demande montrée jusqu'à ce que la lecture tranche.
- Ablations, chacune rouge : purge du détail, purge des autres vues, dernière demande montrée, raccourcis,
  planification, récents.
