---
id: TCK-3789
title: "Un numéro étranger juste n’est plus dit « pas valide » : c’est son indicatif qui n’est pas servi"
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
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-329--refus-à-code-de-lapi-ramenés-à-une-phrase-générique-sur-les-pages-sans-session"
tags: [front, auth, telephone, invitation, erreurs, pistes]
---

## Objectif utilisateur

Une personne à l’étranger comprend que le code ne partira pas vers son pays, et prend l’autre voie de l’écran au lieu de corriger un numéro juste.

## Contexte

Réf : **P329.05** du fichier de pistes. L’API distingue l’indicatif refusé (`phone_country_not_allowed`) du numéro mal formé ; les écrans lisaient tout 422 comme « Ce numéro n’est pas valide ». TCK-2604 comptait pourtant « indicatif refusé » parmi les messages distincts à garder.

## Décision du porteur (déléguée)

> pour le seul code `phone_country_not_allowed`, dire « Les codes par SMS ne sont pas envoyés vers cet indicatif. », puis l'autre voie de l'écran : l'e-mail à la connexion et à la publication sans compte, le mot de passe sur une invitation par e-mail ; sur une invitation par SMS ou partagée, la phrase seule, sans citer le mot de passe, tant que P329.02 n'est pas tranchée ; un numéro mal formé garde « Ce numéro n'est pas valide » ; l'aide « À l'étranger ? Commencez par + » ne change pas ; le test de TCK-2604 est corrigé ; tests : `+33` et numéro mal formé → deux phrases distinctes sur chaque écran, et aucune mention du mot de passe sur une invitation par SMS ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

Aucun changement d’API. Lu : 422 `phone_country_not_allowed` des deux demandes de code.

## Contraintes strictes (métier)

- Sur une invitation par SMS ou partagée, le mot de passe n’est jamais cité.
- Un numéro mal formé garde « Ce numéro n’est pas valide ».
- L’aide du champ ne change pas.

## Delta à produire

- [x] Connexion et publication sans compte : la phrase de l’indicatif, puis l’e-mail.
- [x] Invitation par e-mail : la phrase, puis le mot de passe ; par SMS ou partagée, la phrase seule.
- [x] Test de TCK-2604 corrigé ; textes `fr` et `en`, texte français en `wo`.

## Critères d'acceptation

- [x] AC1 — Sur chacun des cinq écrans, un indicatif non servi et un numéro mal formé donnent deux phrases distinctes.
- [x] AC2 — Aucune mention du mot de passe sur une invitation par SMS ou partagée.

## Hors périmètre

- P329.01 et P329.02, réservées au porteur : refuser ou accompagner une invitation vers un indicatif non servi.
- Un lien vers l’e-mail dans la feuille de publication.

## Notes d'implémentation

- La feuille de publication sans compte ne montre pas de lien vers l’e-mail au premier essai : la phrase le nomme, mais il faut passer par la connexion. Un lien y ferait quitter une annonce dont le brouillon n’est pas toujours durable (photos en mémoire).
- Ablations : le mot de passe cité partout → 2 rouges (SMS, partagée) ; le code non lu par la connexion → 2 rouges (connexion, publication).
