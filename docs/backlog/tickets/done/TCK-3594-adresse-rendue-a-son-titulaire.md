---
id: TCK-3594
title: "Une adresse jamais vérifiée passe à son titulaire quand Google l'atteste"
status: done
phase: P2
family: back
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
    - "docs/models-spec.md#1-user"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [back, auth, oauth, notifications, pistes]
---

## Objectif utilisateur

Une faute de frappe ou un abus sur un autre compte n'empêche plus le titulaire d'une adresse d'entrer par Google.

## Contexte

Réf : **P296.07** du fichier de pistes. N'importe quel compte pouvait poser une adresse sans la prouver, et fermer Google à son titulaire. ADR-0033, amendement du 2026-12-25, point 2.

## Décision du porteur

> le fournisseur atteste l'adresse (`true`) et le compte qui la porte ne l'a jamais vérifiée : si ce compte a un numéro vérifié, l'adresse lui est retirée sous verrou, l'opération est journalisée et la personne avertie par SMS et dans l'application, puis le titulaire entre dans un compte à lui ; sans numéro vérifié → 409 de P296.01, rien ne change ; adresse vérifiée chez l'autre → 409 ; jamais de rattachement au compte de l'autre ; tests : les trois cas, et deux retours simultanés ; spec : ADR-0033, écrite ou amendée par la session

## Contrat de données

Aucun champ de plus. Un code de notification neuf : `account.email_released` (SMS et cloche), non désactivable, sans paramètre.

## Contraintes strictes (métier)

- Jamais de rattachement au compte de l'autre : le titulaire a un compte à lui.
- L'adresse n'est retirée que si Google l'atteste, si l'autre ne l'a jamais vérifiée, et s'il lui reste un numéro vérifié pour entrer.
- Dans tous les autres cas, 409 `auth.oauth_email_taken` et rien ne change.

## Delta à produire

- [x] `OAuthProvisioningService` : lecture du porteur sous verrou, retrait de l'adresse, trace `email_released` au journal, avis.
- [x] `account.email_released` : code, classement, textes (`fr`, `en` ; `wo` en français).

## Critères d'acceptation

- [x] AC1 — Porteur non vérifié avec un numéro vérifié → adresse retirée, compte neuf pour le titulaire, SMS et cloche, une trace.
- [x] AC2 — Sans numéro vérifié, ou adresse vérifiée chez l'autre → 409, rien ne change.
- [x] AC3 — Deux retours simultanés → un compte ; l'essai annulé n'envoie pas d'avis et ne laisse pas de trace.

## Hors périmètre

- Une échéance qui libérerait une adresse jamais vérifiée.
- Réinitialiser le mot de passe d'une adresse posée sur le compte d'un autre fait toujours entrer dans ce compte.

## Notes d'implémentation

- Deux cas que la décision ne nomme pas restent au refus : un compte bloqué, et la connexion par téléphone éteinte (`auth.phone_login.enabled`), où le numéro vérifié n'ouvre rien et où le compte perdrait sa seule entrée.
- Conséquence de la règle : une personne dont l'adresse n'a jamais été vérifiée, et qui entre par Google au lieu de son numéro, ouvre un second compte. L'avis le lui dit.
- Avant correctif, 4 rouges sur 11. Ablations : sans l'attestation → 2 rouges, sans le verrou → 1, sans chacune des quatre conditions → 1. L'envoi après validation tient à la file (`after_commit`), pas à ce service.
- Le SMS doit tenir en deux segments de 67 caractères : le premier texte, à 144, a rougi `SmsSegmentsTest`.
