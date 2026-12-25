---
id: TCK-3718
title: "Une session révoquée ramène, après la connexion, à la page demandée"
status: done
phase: P2
family: front
estimate: S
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

La personne qui ouvre un lien d'e-mail avec une session révoquée arrive, une fois reconnectée, sur la page du lien.

## Contexte

Réf : **P316.05** du fichier de pistes. Sans cookie, le proxy portait déjà l'adresse ; avec un cookie que l'API refuse, la mise en page redirigeait vers `session-expired` nu, et la connexion menait à l'accueil.

## Décision du porteur

> validé — le proxy pose l'adresse demandée dans un en-tête interne, toujours écrasé s'il vient du client, et `session-expired` la rend à la connexion, bornée au site ; pour `/app` comme pour la console ; tests : cookie révoqué sur `/app/leases/12?geste=reviser` → la connexion porte cette adresse ; en-tête forgé par le client → ignoré

## Contraintes strictes (métier)

- L'adresse passe par `destinationInterne` : jamais hors du site.
- Ce que le client écrit sous le nom de l'en-tête ne passe sur aucune page que sert le proxy.

## Delta à produire

- [x] Le proxy pose l'adresse demandée sur la requête, pour toute page qu'il laisse passer.
- [x] `getMeAction` et `getMeOperateurAction` la donnent à `session-expired`.
- [x] Tests : vrais proxy, actions et route, enchaînés.

## Critères d'acceptation

- [x] AC1 — Cookie révoqué sur `/app/leases/12?geste=reviser` : la connexion porte cette adresse, requête comprise.
- [x] AC2 — De même pour la console et pour un parcours d'accueil.
- [x] AC3 — En-tête forgé par le client : ignoré.

## Hors périmètre

- La sortie d'une impersonation échue, qui ramène à la console comme avant.

## Notes d'implémentation

- `_rsc` n'entre pas dans l'adresse : Next le retire de la requête que reçoit le proxy (lu, `server/web/adapter.js`).
- Une adresse à extension de fichier (`/app/x.js`) échappe au `matcher`, donc à l'écrasement : un en-tête forgé n'y touche que la requête de qui l'écrit, et reste borné au site.
- Ablation : l'en-tête du client gardé quand il existe, 4 rouges sur 7. Avant correctif, 7 sur 7.
