---
id: TCK-3351
title: "Le retour d'une connexion par un fournisseur n'est accepté que du navigateur qui l'a demandée"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models: []
  adr:
    - "docs/adr/0010-auth-token-sanctum-en-cookie.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-277--requêtes-venues-dun-autre-site-vers-les-route-handlers-de-next"
tags: [front, auth, oauth, securite, pistes]
---

## Objectif utilisateur

Personne ne se retrouve connecté au compte d'un autre en ouvrant un lien de retour préparé.

## Contexte

Réf : **P277.03** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2 (connexion par un fournisseur). L'API vérifie que Takussan a émis le `state`, pas à quel navigateur.

## Décision du porteur

> le `state` se lie au navigateur qui part : le front en garde l'empreinte au départ dans un cookie `HttpOnly`, `Secure` et `SameSite=Lax` de 10 minutes, propre au fournisseur, et la compare avant d'appeler l'API ; absent ou différent → `/auth/login?error=oauth_invalid`, aucun appel, aucune session ; le cookie s'efface au retour ; tests : retour sans départ, avec un autre `state`, avec le bon ; spec : ADR-0010, amendée par la session

## Contrat de données

L'API ne change pas. Deux routes du front : `POST /api/auth/oauth/depart` et `POST /api/auth/oauth/retour`, corps `{ provider, state }` ; la première rend 204 et pose le cookie, la seconde rend `{ reconnu }` et l'efface.

## Delta à produire

- [x] `src/lib/depart-oauth.ts` et les deux routes.
- [x] `oauthRedirect` dépose l'empreinte avant de rendre l'adresse du fournisseur : tous les départs (connexion, publication) y passent.
- [x] `oauthCallback` compare avant d'appeler l'API ; la page de retour rend `oauth_invalid`.
- [x] Un retour annulé efface aussi l'empreinte.

## Critères d'acceptation

- [x] AC1 — Retour sans départ dans ce navigateur, ou avec un autre `state` → `/auth/login?error=oauth_invalid`, aucun appel à l'API, aucune session.
- [x] AC2 — Retour avec le bon `state` → la session s'ouvre.
- [x] AC3 — Le cookie est `HttpOnly`, `SameSite=Lax`, de 10 minutes, propre au fournisseur, et ne porte que l'empreinte.
- [x] AC4 — Le cookie s'efface au retour, reconnu ou non.

## Hors périmètre

- La connexion Apple (P277.05). Elle revient en `POST` depuis son site, où un cookie `Lax` ne part pas ; elle n'est configurée nulle part au relevé du 2026-11-19.
- Le parcours complet chez un vrai fournisseur, non joué.

## Notes d'implémentation

- `Secure` en production seulement, comme `auth_token` : en local, le site est en `http`.
- L'échange du `code` part toujours du navigateur vers l'API, pas du serveur du front : l'IP et l'appareil de la connexion restent ceux de la personne.
- Le fournisseur est dans le corps, pas dans le chemin : la garde des segments dynamiques exige qu'un tel gestionnaire joigne l'API, ce que ces deux routes ne font jamais.
- Deux départs chez le même fournisseur dans deux onglets : seul le dernier revient.
- Ablations, chacune remise : retour non comparé → 2 rouges ; empreinte non comparée → 2 ; effacement sans le chemin du cookie → 4 ; motif → 1.
