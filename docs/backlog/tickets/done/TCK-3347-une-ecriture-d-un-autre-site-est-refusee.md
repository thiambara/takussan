---
id: TCK-3347
title: "Les route handlers du front refusent toute écriture partie d'un autre site"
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
tags: [front, auth, securite, pistes]
---

## Objectif utilisateur

Aucun autre site ne peut ouvrir, fermer ou changer la session d'une personne sur Takussan.

## Contexte

Réf : **P277.02** et **P277.04** du fichier de pistes, `validé` par le porteur le 2026-12-23. Critère accordé : V2 (ouverture et fermeture de session). Un seul ticket : même cause et même contrôle, que la décision demande de livrer ensemble.

## Décision du porteur

**P277.02**

> toute écriture reçue par un gestionnaire de route du front est refusée en 403 quand `Sec-Fetch-Site` vaut `cross-site`, ou, en son absence, quand `Origin` désigne un autre site, par une fonction commune ; un corps qui n'est pas du JSON est refusé par `set-token` ; `revalidation/fiche`, appelé par l'API et signé, reste à part ; garde : un test parcourt les gestionnaires qui exportent `POST`, `PUT`, `PATCH` ou `DELETE` et exige le refus ; à livrer avec P277.04 ; spec : ADR-0010, amendée par la session

**P277.04**

> le contrôle d'origine de P277.02 s'applique à `auth/logout`, `auth/set-token` et `impersonation/stop` : requête d'un autre site → 403 sans `Set-Cookie` ; tests : un par gestionnaire, et la déconnexion depuis Takussan révoque toujours le jeton ; spec : ADR-0010, amendée par la session

## Contrat de données

L'API ne change pas. Refus du front : 403 `{ "code": "cross_site_request" }`, sans `Set-Cookie`. `set-token` rend 400 `invalid_json_body` sur un corps qui n'est pas annoncé en JSON.

## Delta à produire

- [x] `src/lib/requete-d-un-autre-site.ts` : la règle, en un seul endroit.
- [x] Appel en tête des 21 fichiers de gestionnaires qui écrivent (35 méthodes).
- [x] `set-token` n'accepte que `application/json`.
- [x] Garde qui exécute chaque gestionnaire d'écriture trouvé sur le disque.

## Critères d'acceptation

- [x] AC1 — `Sec-Fetch-Site: cross-site` → 403, sans cookie ni appel à l'API, pour chaque gestionnaire d'écriture.
- [x] AC2 — Sans cet en-tête, `Origin` d'un autre site ou opaque → même refus.
- [x] AC3 — `auth/logout`, `auth/set-token` et `impersonation/stop` n'effacent rien pour un autre site.
- [x] AC4 — La déconnexion partie de Takussan révoque toujours le jeton.
- [x] AC5 — `revalidation/fiche` reste à part.

## Hors périmètre

- Les lectures à effet (export, relais d'impersonation) et le corps illisible : TCK-3349.
- Le parcours d'un formulaire d'un autre site au navigateur : la garde des agents refuse les écritures HTTP.

## Notes d'implémentation

- L'hôte se compare à `Host`, pas à `request.url` : dans l'image, l'adresse de `request.url` est interne. L'origine publique du site est admise aussi, si un mandataire réécrit `Host`.
- `same-site` passe : la décision ne vise que `cross-site`.
- Une requête sans `Sec-Fetch-Site` ni `Origin` passe : ce n'est pas un navigateur, elle n'a pas de cookie à détourner.
- Avant correctif, les 35 méthodes balayées rougissent, plus le corps en `text/plain`. Ablations, chacune remise : `Origin` ignoré → 37 rouges ; `Sec-Fetch-Site` ignoré → 36 ; un gestionnaire oublié → 1 ; type du corps → 1.
