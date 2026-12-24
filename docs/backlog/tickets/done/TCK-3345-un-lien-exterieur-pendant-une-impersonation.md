---
id: TCK-3345
title: "Un lien suivi depuis un autre site pendant une impersonation ne montre plus l'espace de l'opérateur"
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
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#83-impersonationsession-"
  adr:
    - "docs/adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-277--requêtes-venues-dun-autre-site-vers-les-route-handlers-de-next"
tags: [front, impersonation, securite, pistes]
---

## Objectif utilisateur

L'opérateur qui ouvre un lien de courriel pendant une session d'impersonation arrive sur la page, lue en tant que la cible.

## Contexte

Réf : **P277.01** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2 (session d'impersonation, attributs de ses cookies).

Le jeton d'impersonation est en `SameSite=Strict`. Une navigation partie d'un autre site ne le porte pas ; le serveur en concluait « pas de session » et servait l'opérateur, son jeton dans la page, sous la bannière au nom de la cible.

## Décision du porteur

> pendant une session d'impersonation, le serveur du front ne sert jamais le compte de l'opérateur dans l'espace applicatif : le témoin, sans secret, passe en `SameSite=Lax`, le jeton d'impersonation reste en `Strict` ; témoin présent sans ce jeton → la page ne rend ni jeton ni compte et se recharge depuis la même origine, et les relais de l'espace applicatif refusent au lieu de prendre `auth_token` ; un témoin périmé s'efface sans boucle de rechargement ; la console garde le jeton de l'opérateur ; tests : témoin seul → `initialToken` nul, aucun nom de l'opérateur, aucun relais ni export avec `auth_token` ; spec : ADR-0055 § 6, amendée par la session

## Contrat de données

Aucun appel d'API neuf. Une route du front, `GET /api/impersonation/reprise?vers=<chemin interne>`, sans secret.

## Delta à produire

- [x] Témoin en `Lax`, lu par le serveur : `enImpersonation`, `sessionSansJeton`.
- [x] `getToken`, `jetonEspaceApplicatif`, le profil actif et la mise en page racine : rien de l'opérateur sous un témoin seul.
- [x] Le proxy détourne tout document vers la route de reprise.
- [x] La route de reprise : page vide qui se rappelle, puis la page demandée ; effacement du témoin périmé.
- [x] `GET /api/auth/me` refuse sous un témoin seul.

## Critères d'acceptation

- [x] AC1 — Témoin seul : `initialToken` nul, aucun compte ni nom de l'opérateur dans la page.
- [x] AC2 — Témoin seul : l'export et la relecture du compte refusent sans joindre l'API.
- [x] AC3 — Le lien d'un autre site aboutit à la page demandée, lue en tant que la cible.
- [x] AC4 — Un témoin périmé s'efface au second passage ; un autre site ne peut pas provoquer cet effacement.
- [x] AC5 — `getOperatorToken` rend toujours le jeton de l'opérateur.

## Hors périmètre

- Les écritures et lectures d'un autre site vers les route handlers : TCK-3347 et TCK-3349.

## Notes d'implémentation

- Une redirection ne suffit pas : toute la chaîne partie d'un autre site reste sans cookie `Strict`. Il faut un document
  qui navigue lui-même ; `location.reload()` garderait l'origine du premier départ, d'où une balise `refresh` vers une
  autre adresse.
- L'effacement du témoin est jugé par `Sec-Fetch-Site`, pas par un paramètre d'adresse, qu'un autre site écrirait dans
  son lien. `passage=2` ne sert qu'aux navigateurs qui n'envoient pas cet en-tête.
- `auth/me` rend 409 et non 401 : sur un 401, `refreshUser` appelle la déconnexion, qui fermerait la session de l'opérateur.
- La console passe aussi par la reprise quand elle s'ouvre depuis un autre site : elle revient avec les deux cookies.
- Joué dans Chrome (`next dev`, fausse API locale, départ sur `127.0.0.1`, arrivée sur `localhost`), page publique : l'API
  ne reçoit que le jeton de la cible, le nom et le jeton de l'opérateur sont absents du HTML ; témoin périmé : deux
  passages, puis la page. `/app` n'a pas été ouvert au navigateur.
- Ablations, chacune remise : témoin ignoré → 7 rouges ; `passage` seul juge → 2 ; `auth/me` → 1 ; proxy → 4.
