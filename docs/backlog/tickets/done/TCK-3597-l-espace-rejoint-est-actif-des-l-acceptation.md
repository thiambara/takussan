---
id: TCK-3597
title: "L'espace qu'une invitation fait rejoindre est actif dès l'acceptation"
status: done
phase: P1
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
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-305--linvité-qui-accepte-puis-quitte-son-assistant-dentrée-avant-la-fin"
tags: [onboarding, invitations, espaces]
---

## Objectif utilisateur

Qui accepte une invitation puis quitte l'assistant se retrouve chez l'agence qu'il vient de rejoindre, et non dans son ancien espace.

## Contexte

Réf : **P305.07** du fichier de pistes. Seule la fin de l'assistant posait le cookie `active_profile_id`. `docs/features.md` dit qu'à l'acceptation le profil « devient le profil actif ».

## Décision du porteur (déléguée)

le profil rejoint devient le profil actif dès l'acceptation, comme l'écrit `docs/features.md:691`, par les deux voies (compte connecté, et code par SMS ou appel, après l'ouverture de la session), pour les rôles bailleur, agent, administrateur d'agence et prestataire : le cookie `active_profile_id` prend le profil que la fin de l'assistant y pose déjà ; l'espace retenu sur le compte (`last_active_profile`) n'est pas écrit, l'ADR-0004 le réservant à un choix de la personne ; la cooptation d'un super-admin ne change pas ; tests : compte à deux espaces, par chaque voie → l'espace rejoint est actif après l'acceptation, assistant quitté, et `last_active_profile` est inchangé

## Hypothèses (mode sans humain)

- La voie mot de passe, qui ouvre aussi une session, est traitée comme les deux autres.
- Quand cette voie ne peut pas ouvrir la session elle-même (invitation par SMS sans e-mail), la personne passe par la connexion : l'espace se pose alors à la fin de l'assistant, comme avant.

## Delta à produire

- [x] `POST /api/me/active-profile` (route handler du front) relit les profils du compte et pose le cookie, sans appeler le `PATCH` de l'API.
- [x] `profilDInvitation(role, id)` : `owner`, `agent` (les trois rangs et l'administrateur d'agence) et `service_provider` ; rien pour un super-administrateur.
- [x] `useRejoindreLEspace` est appelé par les trois voies, après l'ouverture de la session.

## Critères d'acceptation

- [x] Compte à deux espaces, connecté, invité comme bailleur, agent, administrateur d'agence ou prestataire : l'espace rejoint est actif avant l'assistant.
- [x] Par code et par mot de passe : de même, après `set-token`, qui efface le cookie.
- [x] `last_active_profile` n'est pas écrit : aucun `PATCH`.
- [x] Cooptation d'un super-administrateur : l'espace ne change pas.
- [x] Un profil que le compte ne porte pas est refusé, sans cookie.

## Hors périmètre

- L'espace retenu à la prochaine connexion (ADR-0004) ne change pas.

## Notes d'implémentation

- Un route handler et non l'action serveur qui accepte : une action qui pose un cookie re-rend la page, et celle de l'invitation, désormais acceptée, aurait montré « déjà acceptée » avant l'assistant.
- Un échec de cette pose est silencieux : l'invitation est acceptée, et la fin de l'assistant pose le même espace.
- Ablations : pose avant `openSession` → le cas du code rougit ; contrôle d'appartenance retiré → le cas du profil étranger rougit.
