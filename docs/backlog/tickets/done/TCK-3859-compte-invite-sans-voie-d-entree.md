---
id: TCK-3859
title: "Un compte né d'une invitation a toujours une voie d'entrée"
status: done
phase: P1
family: full
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#21-authentification--comptes"
  models:
    - "docs/models-spec.md#48-invitation-"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-329--refus-à-code-de-lapi-ramenés-à-une-phrase-générique-sur-les-pages-sans-session"
tags: [back, front, invitation, telephone, pistes]
---

## Objectif utilisateur

Une personne à l'étranger, invitée par une agence, peut toujours revenir dans le compte qu'elle vient de créer.

## Contexte

Réf : **P329.02** du fichier de pistes, livrée avec TCK-3857 (P329.01). Une invitation par SMS vers un indicatif que `sms.otp_allowed_country_codes` ne sert pas créait un compte sans adresse, à un numéro vers lequel aucun code ne part. L'amendement d'ADR-0033 du 2026-12-26 est déjà écrit.

## Décision du porteur

> inviter un numéro que `countryAllowed()` écarte exige une adresse e-mail, sur toutes les surfaces d'invitation, et l'invitation part aussi par e-mail ; à l'acceptation, l'API refuse en 422 à code qu'un compte naisse sans adresse avec un tel numéro, et la page demande alors une adresse, qui se vérifie comme toute adresse saisie ; l'invitation n'est pas consommée par ce refus ; les comptes déjà nés sans voie d'entrée se comptent par une commande en lecture seule, sans être modifiés ; amendement d'ADR-0033 ; livré avec P329.01 ; tests : chaque surface en `+33` sans e-mail → 422, avec e-mail → 201 ; acceptation sans adresse → 422 et invitation toujours ouverte ; tout compte né d'une invitation a au moins une voie de connexion ouverte ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- Toute invitation (agents, bailleurs, prestataires, clients) : 422 `invitation.email_required_for_country`, `errors.email`.
- `POST /api/invitations/{token}/accept` accepte `email` (facultatif) : 422 `invitation.email_required` ou `invitation.email_taken`, `errors.email`.
- `php artisan account:count-without-login` : deux nombres, lecture seule.

## Contraintes strictes (métier)

- Les refus précèdent toute écriture : l'invitation reste ouverte.
- L'adresse saisie n'est jamais marquée vérifiée : elle reçoit le courriel de vérification de l'inscription.
- Un numéro servi, ou une invitation par e-mail, ne demande rien et ignore l'adresse envoyée.

## Delta à produire

- [x] Refus à l'envoi, dans `InvitationService::send()`, que les quatre surfaces traversent.
- [x] Adresse exigée à la création du compte, et sa vérification.
- [x] Le champ adresse sur la page d'invitation, quand l'API le réclame ; textes `fr`, `en`, français en `wo`.
- [x] Commande de comptage, et l'action de déploiement qui la lance.

## Critères d'acceptation

- [x] AC1 — Chaque surface en `+33` sans e-mail → 422, rien d'écrit ; avec e-mail → 201, et le courriel part.
- [x] AC2 — Acceptation sans adresse → 422, aucun compte, invitation toujours ouverte ; adresse déjà prise → 422.
- [x] AC3 — Avec une adresse, le compte naît non vérifié, et le courriel de vérification part.
- [x] AC4 — Tout compte né d'une invitation a au moins une voie de connexion ouverte.
- [x] AC5 — La commande compte sans rien écrire ni afficher de donnée personnelle.

## Hors périmètre

- Modifier les comptes déjà nés sans voie d'entrée : la décision ne demande que leur compte.
- Relancer une ancienne invitation par SMS vers un tel numéro reste permis : l'invité donnera son adresse.

## Notes d'implémentation

- Lecture littérale de la décision : l'envoi exige l'adresse même si un compte a déjà vérifié ce numéro. L'exception ne vaut que pour le lien partagé (TCK-3857).
- La recherche d'une adresse prise inclut les comptes supprimés, que l'index unique voit aussi.
- Le mot de passe redevient l'issue proposée sur une invitation par SMS (TCK-3789 l'y avait retiré tant qu'il ouvrait un compte sans voie d'entrée). Jamais sur une partagée.
- Ablations : refus d'envoi retiré → 4 rouges ; adresse non exigée → 3 ; vérification non envoyée → 1 ; adresse prise non contrôlée → 1.
