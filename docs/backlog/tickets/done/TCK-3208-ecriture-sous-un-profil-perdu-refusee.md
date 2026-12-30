---
id: TCK-3208
title: "Une écriture faite sous un espace perdu est refusée, au lieu de se ranger dans une autre agence"
status: done
phase: P2
family: full
estimate: M
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: [TCK-3210]
spec_refs:
  features:
    - "docs/features.md#profils--contexte-actif-tck-138--tck-142"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-262--écran-resté-ouvert-quand-le-droit-tombe-ou-que-la-relecture-échoue"
  adr:
    - "docs/adr/0004-profil-actif-resolu-par-middleware.md"
tags: [api, front, profils, securite, pistes]
---

## Objectif utilisateur

L'agent écarté d'une agence, encore actif dans une autre, apprend que son accès a pris fin quand il enregistre,
au lieu de créer sans le savoir ses clients et ses biens dans l'autre agence.

## Contexte

Réf : **P262.01** du fichier de pistes, `validé` (V6 et V2 ; ADR-0004, amendement du 2026-12-23).

Le navigateur garde l'indice du profil perdu. L'API l'ignorait sans le dire et retombait sur le profil restant :
`POST /api/customers` rendait 201, la ligne rangée dans l'autre agence.

## Décision du porteur

validé — une écriture dont l'indice `X-Active-Profile-Hint` désigne un profil du compte qui n'est plus actif est refusée en 409 par un code propre, et rien n'est écrit ; les lectures gardent l'indice muet, comme les routes `auth`, `me` et publiques ; l'écran dit que l'accès à cet espace a pris fin et garde la saisie ; test : suspendu puis retiré de A, `POST` sous l'indice de A → 409, aucune ligne dans B (ADR-0004, amendement du 2026-12-23)

## Contrat de données

- `409 { code: "profile.no_longer_active", message }` sur une écriture authentifiée dont `X-Active-Profile-Hint`
  désigne un profil du compte qui n'est plus actif (suspendu, clos, retiré). Rien n'est écrit.
- Les lectures ne changent pas.

## Direction UX / Artistique

Un message d'erreur qui reste jusqu'à ce qu'on le ferme ; l'écran et la saisie ne bougent pas.

## Contraintes strictes (métier)

- Un indice étranger, illisible, ou qui désigne un profil jamais activé reste muet : le dire renseignerait sur le
  profil d'un autre, ou bloquerait une activation en cours.

## Delta à produire

- [x] `ActiveProfileResolver::aCesseDEtreActif` et le refus dans `ResolveActiveProfile`.
- [x] Le code et ses textes (`lang/*/errors.php`) ; en `wo`, le texte français, à traduire.
- [x] La coque de `/app` dit le refus, quel que soit l'écran d'où part l'écriture.
- [x] Les écrans qui lisent 409 comme leur propre conflit laissent passer ce code.
- [x] Tests.

## Critères d'acceptation

- [x] AC1 — Suspendu puis retiré de A, `POST` sous l'indice de A : 409, aucune ligne dans B.
- [x] AC2 — Les lectures, et les routes `auth`, `me` et publiques, gardent l'indice muet.
- [x] AC3 — Un indice étranger, illisible ou jamais actif ne refuse aucune écriture.
- [x] AC4 — L'écran dit que l'accès a pris fin et garde la saisie.
- [x] AC5 — Un écran qui traduit 409 en « déjà membre » ne le fait pas pour ce code.

## Hypothèses

- Même silence pour la console (`admin`), l'activation d'un espace (`onboard/complete`, `host/individual`) et
  l'autorisation des canaux temps réel : ces routes n'écrivent pas dans l'agence de l'indice.
- Une route sans `auth:sanctum` (invitation, lien de partage) ne juge pas l'indice.
- Les favoris et les notifications, hors de `api/me`, sont refusés comme le reste.

## Hors périmètre

- Les gestes passés par une action serveur ou un appel sans `useApiMutation` : ils affichent le message de l'API là
  où ils affichent déjà leurs erreurs, sans le message de la coque.

## Notes d'implémentation

- Avant correctif : 201 au lieu de 409, suspendu comme retiré.
- Ablations de l'API, chacune rouge : le refus (2), la liste des routes exemptées, les lectures, les profils retirés,
  l'état « brouillon », l'exigence de session. Du front : l'abonnement aux écritures (2), la reconnaissance du code
  (2), le tri dans l'invitation d'un bailleur (1).
- Le profil retiré est supprimé en douceur : sans `withTrashed`, l'indice paraît étranger et reste muet.
