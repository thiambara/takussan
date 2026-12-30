---
id: TCK-3596
title: "Après Google, « Un compte existe déjà avec cette adresse » se dit, avec de quoi y entrer"
status: done
phase: P2
family: full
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
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [front, back, auth, oauth, publication, pistes]
---

## Objectif utilisateur

Qui a déjà un compte par e-mail et passe par Google comprend pourquoi il n'entre pas, et entre par son e-mail.

## Contexte

Réf : **P296.01** du fichier de pistes. Le 409 s'affichait « Le fournisseur a refusé la connexion », et le message de l'API renvoyait à des « paramètres » où rien ne lie un compte.

## Décision du porteur

> le 409 `auth.oauth_email_taken` se dit « Un compte existe déjà avec cette adresse », sur `/auth/login` et `/publish`, avec l'entrée par e-mail et « Mot de passe oublié » ; le message de l'API ne cite plus un geste absent ; lier Google attend l'écran de P296.06 ; tests : 409 → ce message aux deux endroits, autre refus → message d'aujourd'hui ; texte français en `wo` ; spec : ADR-0033, écrite ou amendée par la session

## Contrat de données

Aucun changement de forme. Lu : 409 `auth.oauth_email_taken`.

## Contraintes strictes (métier)

- Le code voyage dans l'URL : il vient de la liste fermée de TCK-3508.
- Le retour sur `/publish` reste une constante de la liste blanche (TCK-2777), l'annonce intacte.

## Delta à produire

- [x] Le code `oauth_email_taken` et son texte, aux deux portes.
- [x] `/auth/login` s'ouvre alors sur la voie e-mail, où est « Mot de passe oublié ».
- [x] La feuille de `/publish` propose l'entrée par e-mail et « Mot de passe oublié », qui ramènent sur l'annonce.
- [x] Le message de l'API ne cite plus que des gestes qui existent.

## Critères d'acceptation

- [x] AC1 — 409 `auth.oauth_email_taken` → ce message sur `/auth/login` et sur `/publish`.
- [x] AC2 — Un autre 409, ou tout autre refus, garde le message d'aujourd'hui, et `/publish` n'y ajoute pas les liens.
- [x] AC3 — L'entrée par e-mail et « Mot de passe oublié » sont offerts aux deux endroits.

## Hors périmètre

- Lier Google à un compte existant : P296.06, l'écran « Comptes connectés ».

## Notes d'implémentation

- Avant correctif, 4 tests rouges sur 120.
- Les libellés des deux liens existaient (`auth.porte.utiliserEmail`, `auth.voieEmail.oublie`) ; seule la phrase est neuve.
- Le texte wolof de l'API est remplacé par le français, comme la décision le demande : il citait le geste absent.
