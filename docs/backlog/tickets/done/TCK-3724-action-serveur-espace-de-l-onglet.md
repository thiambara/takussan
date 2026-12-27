---
id: TCK-3724
title: "Une action serveur écrit dans l'espace que tient l'onglet, pas dans celui du cookie"
status: done
phase: P2
family: front
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-316--navigations-que-lapplication-décide-seule-pendant-une-saisie"
tags: [front, auth, pistes]
---

## Objectif utilisateur

Une personne qui travaille pour deux agences dans deux onglets range chaque client et chaque bien dans l'agence que l'onglet affiche.

## Contexte

Réf : **P316.01** du fichier de pistes. Le cookie `active_profile_id` est commun aux onglets ; un appel du navigateur portait l'espace de l'onglet, une action serveur celui du cookie. Décision d'architecture : ADR-0004, amendement du 2026-12-25.

## Décision du porteur

> ## Décision du porteur

> validé — toute écriture d'une action serveur se fait dans l'espace que tient l'onglet, passé en `activeProfileId`, et non dans celui du cookie ; sous impersonation, l'espace reçu est ignoré ; un onglet sans espace le dit, au lieu de retomber sur le cookie ; l'API garde son 409 si le profil n'est plus actif ; tests : deux onglets, deux espaces → client et bien rangés dans l'espace affiché ; une garde recense les actions qui écrivent ; spec : ADR-0004, amendée par la session

## Contraintes strictes (métier)

- L'API reste juge : un profil qui n'est plus actif rend toujours 409.
- Sous impersonation, aucun espace de l'opérateur n'est transmis (ADR-0055, invariant 11).

## Delta à produire

- [x] `apiRequest` : `activeProfileId: null` dit « aucun espace », sans repli ; omis, le repli de TCK-1996 reste.
- [x] `espaceDeLOnglet()` côté navigateur, `espaceDEcriture()` côté serveur (forme vérifiée, impersonation ignorée).
- [x] 40 actions qui écrivent dans un espace prennent l'espace en dernier argument, obligatoire ; leurs écrans l'envoient.
- [x] Une garde recense toutes les actions serveur et joue chaque écriture.

## Critères d'acceptation

- [x] AC1 — L'onglet tient `agent:1`, le cookie dit `agent:2` : chacune des 40 écritures part sous `agent:1`.
- [x] AC2 — Un onglet sans espace n'envoie aucun indice, et ne prend pas celui du cookie.
- [x] AC3 — Sous impersonation, l'espace reçu est ignoré ; une valeur qui n'a pas la forme d'un espace aussi.
- [x] AC4 — Un bien créé en plusieurs écritures (équipements, photos, contacts, publication) les fait toutes sous l'espace où il est né, reprise après échec comprise.
- [x] AC5 — Une action neuve non rangée fait rougir la garde.

## Hors périmètre

- Les lectures du serveur suivent encore le cookie. Après une écriture, le re-rendu de la mise en page peut donc faire passer l'onglet à l'espace de l'autre : l'écriture est bien rangée, l'écran suivant montre l'autre agence.
- Les écrans qui nomment leur profil dans l'adresse (`api/me/…-profiles/{id}/…`) et les gestes de la personne : l'espace n'y joue pas (`GestesDeLaPersonne`).

## Notes d'implémentation

- L'espace se lit au geste, et UNE fois par geste : la première action re-rend la mise en page, qui peut changer l'espace avant la suivante. `PropertyWizard` et `PropertyForm` le gardent donc dans une référence.
- Deux parcours ouvrent un espace puis y écrivent aussitôt, avant que l'onglet ne l'apprenne : la publication sans compte et l'assistant du prestataire. L'action qui ouvre l'espace le rend, et l'écran le passe à la suivante.
- Ablations, chacune rouge : repli sur le cookie rétabli (45 cas), espace reçu ignoré (40), impersonation non regardée (1), forme non vérifiée (3), une écriture qui oublie l'espace (7), publication et équipements sous l'espace courant (1 et 1), client sans espace (1).
- `payload.typage.test.ts` : ses deux `@ts-expect-error` se satisfaisaient de l'argument manquant et ne gardaient plus rien ; l'espace y est passé, et l'erreur redevient celle du corps à plat.
- Parcours à deux onglets non joué au navigateur.
