---
id: TCK-3349
title: "Un lien d'un autre site ne lance plus d'export et n'efface plus la session d'impersonation"
status: done
phase: P1
family: bug
estimate: S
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
tags: [front, exports, impersonation, securite, pistes]
---

## Objectif utilisateur

Le journal d'audit ne porte que des exports que la personne a demandés, et une adresse ne ferme pas une session.

## Contexte

Réf : **P277.06** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2 (le relais d'impersonation ferme une session).

## Décision du porteur

> l'export et le relais d'impersonation refusent en 403 une requête `Sec-Fetch-Site: cross-site`, sans appel à l'API, sans journal et sans effacer de cookie ; le lien du courriel vers `activity-logs/export/download` reste ouvert ; `set-token` rend 400 `invalid_json_body` sur un corps illisible ; tests : un par cas ; spec : ADR-0010, amendée par la session

## Contrat de données

L'API ne change pas. Refus du front : 403 `{ "code": "cross_site_request" }` ; `set-token` : 400 `{ "code": "invalid_json_body" }`.

## Delta à produire

- [x] `refusDeLectureDAutreSite` sur `GET /api/export/[entity]` et sur le relais d'impersonation.
- [x] `set-token` rend 400 sur un corps illisible ou qui n'est pas un objet.

## Critères d'acceptation

- [x] AC1 — `GET /api/export/*` avec `Sec-Fetch-Site: cross-site` → 403, l'API n'est pas appelée ; une adresse saisie ou un clic dans Takussan passent.
- [x] AC2 — Le relais d'impersonation, de même → 403, aucun cookie effacé.
- [x] AC3 — Le lien du courriel vers `activity-logs/export/download` atteint toujours l'API.
- [x] AC4 — `set-token` : `a=b`, corps vide, `null`, une chaîne ou un tableau → 400, sans `Set-Cookie`.

## Hors périmètre

- Les écritures d'un autre site : TCK-3347.

## Notes d'implémentation

- Le refus d'une lecture se fonde sur `Sec-Fetch-Site` seul : un lien ne pose pas d'`Origin`. Un navigateur qui n'envoie pas cet en-tête garde donc le comportement d'avant.
- Ablations, chacune remise : export → 1 rouge ; relais → 1 ; corps → 2 ; lien du courriel refusé → 1.
