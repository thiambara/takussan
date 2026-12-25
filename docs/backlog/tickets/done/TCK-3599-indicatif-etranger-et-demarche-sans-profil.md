---
id: TCK-3599
title: "Un numéro étranger s'affiche sans « +221 », et un brouillon sans profil actif n'est plus proposé"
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
    - "docs/models-spec.md#37-serviceproviderprofile-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-305--linvité-qui-accepte-puis-quitte-son-assistant-dentrée-avant-la-fin"
tags: [onboarding, telephone, brouillons]
---

## Objectif utilisateur

L'étape du numéro ne montre plus deux indicatifs, et l'accueil ne propose plus une démarche dont le lien ramène à l'accueil.

## Contexte

Réf : **P305.09** du fichier de pistes. « +221 » était écrit en dur devant le numéro figé. Le bandeau lisait les brouillons sans regarder si leur profil est encore actif.

## Hypothèses (mode sans humain)

- `GET /api/me/profiles` rend les seuls profils actifs : c'est la liste que lisent les pages des trois assistants, donc le bon juge du lien.
- Profils illisibles (panne) : la démarche reste proposée, une saisie ne se cache pas sur une erreur.

## Delta à produire

- [x] `EtapeDuNumero` n'affiche l'indicatif que si `decomposerTelephone` dit le numéro sénégalais.
- [x] `estDemarcheAReprendre(draft, profils?)` écarte un brouillon d'assistant bailleur, agent ou prestataire dont le profil est absent de la liste ; le bandeau lui passe `useMyProfiles`.

## Critères d'acceptation

- [x] `+33612345678` : le numéro entier, sans « +221 ».
- [x] Un numéro sénégalais garde son indicatif.
- [x] Brouillon d'assistant sans profil actif : rien au bandeau, et le brouillon n'est pas supprimé.
- [x] Profil actif : la démarche reste proposée, avec son lien.

## Hors périmètre

- Le brouillon « Passage en pro », lié à une agence et non à un profil, suit sa règle d'avant.

## Notes d'implémentation

- Tant que les profils se lisent, le bandeau ne rend rien : une démarche ne se montre pas pour disparaître. La lecture est celle du menu du compte, partagée.
- Rouge avant correctif : 5 cas. Ablation : type du profil ignoré → le cas « même numéro, autre type » rougit.
