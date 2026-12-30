---
id: TCK-4054
title: "Une annonce déjà créée ne se crée plus une seconde fois quand on reprend son brouillon"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-27
updated: 2026-12-27
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-350--gestes-faits-de-plusieurs-requêtes-coupés-au-milieu"
tags: [front, biens, brouillon, pistes]
---

## Objectif utilisateur

Reprendre le brouillon d'une annonce dont le bien existe déjà mène à sa fiche, ou à une autre annonce, jamais à un second bien.

## Contexte

Réf : **P350.01** du fichier de pistes. « Publier » crée le bien, puis envoie équipements, photos et contacts. L'identifiant du bien n'était gardé qu'en mémoire : page fermée, photo en échec ou publication refusée, la reprise du brouillon créait un second bien.

## Décision du porteur

> **P350.01** — le brouillon retient l'identifiant du bien dès sa création ; à la reprise, l'assistant dit « Cette annonce est déjà créée » avec deux gestes, ouvrir sa fiche ou commencer une autre annonce ; bien supprimé depuis → le dire et repartir du brouillon ; fermer pendant l'envoi avertit (`useAvertissementDepart`) ; annonce commencée sans compte → les photos restent dans le navigateur jusqu'à l'ouverture de la fiche ou au début d'une autre annonce ; tests : fermé pendant les photos, échec partiel puis « Enregistrer et quitter », publication refusée → une seule création à chaque fois ; textes en `fr` et `en`, texte français en `wo`

## Contraintes strictes (métier)

- Le doute (coupure, refus, session absente) vaut « déjà créée » : seul un 404 dit que le bien a été supprimé.
- Aucune donnée neuve à l'API : l'identifiant vit dans le brouillon.

## Delta à produire

- [x] `bien_cree` écrit dans le brouillon dès la création, brouillon du compte comme brouillon local.
- [x] Écran « Cette annonce est déjà créée » : « Ouvrir sa fiche » ou « Commencer une autre annonce ».
- [x] Bien supprimé depuis : l'assistant le dit et repart du brouillon.
- [x] Quitter la page pendant l'envoi avertit (`useAvertissementDepart`).
- [x] Annonce commencée sans compte : les photos restent dans le navigateur jusqu'à l'ouverture de la fiche ou au début d'une autre annonce.

## Critères d'acceptation

- [x] AC1 — Page fermée pendant les photos, puis brouillon repris → une seule création.
- [x] AC2 — Échec partiel puis « Enregistrer et quitter », puis reprise → une seule création.
- [x] AC3 — Publication refusée, puis reprise → une seule création.
- [x] AC4 — Bien supprimé depuis → c'est dit, et publier crée un nouveau bien.
- [x] AC5 — Envoi en cours → `beforeunload` retenu.

## Hors périmètre

- Réponse de la création perdue ET page fermée avant que l'identifiant soit connu : la clé d'idempotence n'est pas gardée dans le brouillon.
