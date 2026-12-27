---
id: TCK-3591
title: "L'intervention jointe à une invitation reste atteignable, une à la fois, après avoir quitté l'assistant"
status: done
phase: P1
family: full
estimate: M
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
tags: [onboarding, prestataire, maintenance, invitations]
---

## Objectif utilisateur

Un prestataire invité pour une intervention la retrouve depuis son accueil s'il a quitté l'assistant. Invité par deux agences, il atteint les deux interventions, l'une après l'autre, chacune avec son agence et son échéance.

## Contexte

Réf : **P305.03**, **P305.08** du fichier de pistes. Rien, hors de l'assistant, ne menait à l'intervention jointe ; et l'API ne lisait que la dernière invitation acceptée, dont la fin d'assistant consommait le lien sans savoir ce que l'écran avait montré.

## Décision du porteur — P305.03

un rappel en tête de l'accueil du prestataire tant que `demandeDOrigine` rend une intervention à son titulaire : son titre, l'agence, l'échéance de réponse quand il y en a une, et un geste « Voir l'intervention » vers `/onboarding/service-provider?sp=…` ; il part dès que le lien est consommé ou que l'intervention n'est plus assignable ; rien n'est assigné à l'acceptation de l'invitation (ADR-0122 inchangé) ; les trois pages d'assistant gardent `?sp=`, `?agent=` ou `?owner=` au passage par la connexion ; le pied de page ne dit « vos réponses sont enregistrées » que si un brouillon l'est ; à livrer avec P305.08 ; tests : invitation acceptée, assistant quitté → l'accueil mène à l'intervention ; lien consommé → plus de rappel ; page ouverte sans session → le paramètre survit à la connexion ; textes en fr et en, le wolof portant le texte français

## Décision du porteur — P305.08

une intervention à la fois : montrer celle de la plus récente invitation acceptée du profil dont le lien n'est pas consommé et dont l'intervention est encore assignable, avec l'agence et l'échéance de cette invitation ; la fin d'assistant reçoit l'identifiant de l'intervention affichée, vérifie qu'elle vient d'une invitation acceptée de ce profil et n'assigne qu'elle ; sans identifiant, ou rejouée, elle n'en assigne aucune autre ; la suivante reste proposée par le rappel de P305.03, avec lequel elle se livre ; tests : deux invitations acceptées, avec et sans intervention pour la seconde → les deux interventions atteintes l'une après l'autre ; rejeu → rien de plus ; identifiant d'une intervention étrangère → refus

## Hypothèses (mode sans humain)

- « Encore assignable » se juge comme `ProviderEligibility`, en comptant aussi la collaboration en attente que la fin d'assistant ouvre ; une pause posée par l'agence n'y compte pas.
- Une session refusée (401) passe elle aussi par la connexion : elle garde le même paramètre que la page ouverte sans session.
- L'assistant de l'hôte individuel garde sa note de brouillon : la décision vise les trois assistants d'invité.

## Delta à produire

- [x] `demandeDOrigine` rend l'intervention de la plus récente invitation acceptée dont le lien n'est pas consommé et dont l'intervention est encore à prendre, avec cette invitation : l'échéance et l'agence (`agency`, clé neuve de la projection) en viennent.
- [x] `POST /api/service-provider/onboard/complete` reçoit `maintenance_request_id` : refus 422 avant toute écriture si aucune invitation acceptée du profil ne la porte ; elle seule est assignée et consommée ; sans identifiant, rien.
- [x] L'assistant envoie l'intervention qu'il a montrée, et garde à l'écran la carte et l'agence quand la page re-rendue apporte la suivante.
- [x] Un rappel en tête de l'accueil du prestataire : titre, agence, échéance, « Voir l'intervention ».
- [x] Les trois pages d'assistant gardent `?sp=`, `?agent=` ou `?owner=` au passage par la connexion, session refusée comprise.
- [x] La note « Vos réponses sont enregistrées » ne s'affiche qu'avec un brouillon écrit.

## Critères d'acceptation

- [x] Deux invitations acceptées, chacune avec son intervention : les deux s'atteignent l'une après l'autre ; un rejeu n'assigne rien de plus.
- [x] La seconde sans intervention : celle de la première reste montrée, avec sa propre échéance.
- [x] L'identifiant d'une intervention étrangère : 422, profil inchangé.
- [x] Assistant quitté : l'accueil mène à l'intervention ; lien consommé ou panne : aucun rappel.
- [x] Page ouverte sans session : le paramètre survit à la connexion ; un paramètre qui n'est pas un nombre est écarté.

## Hors périmètre

- Les lignes d'invitation sur la fiche de l'agence (P305.05).
- L'intervention n'est toujours pas assignée à l'acceptation de l'invitation (ADR-0122 inchangé).

## Notes d'implémentation

- Rouge avant correctif : 7 tests PHP, 17 cas Vitest. Ablation : sans le contrôle d'assignabilité, puis sans le contrôle de l'identifiant, un test PHP rougit à chaque fois.
- Les tests d'interventions d'origine créaient une invitation acceptée SANS collaboration, un état que l'acceptation ne produit pas : leurs jeux de données en créent une.
- Deux invitations acceptées peuvent porter la même intervention : elles se consomment ensemble, sinon un rejeu la reprendrait.
- Un ancien front qui n'envoie pas l'identifiant n'assigne plus rien : l'API et le front partent dans le même déploiement.
- Le wolof des libellés neufs porte le texte français.
