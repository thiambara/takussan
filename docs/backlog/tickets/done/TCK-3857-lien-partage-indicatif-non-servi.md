---
id: TCK-3857
title: "Un lien d'invitation à partager que le code ne peut pas ouvrir n'est plus créé"
status: done
phase: P1
family: full
estimate: S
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

L'administrateur apprend tout de suite qu'un lien partagé ne servirait pas à un membre à l'étranger, et l'invite par e-mail.

## Contexte

Réf : **P329.01** du fichier de pistes. Une invitation partagée ne s'accepte que par le code SMS (ADR-0123 § 4). Vers un indicatif que `sms.otp_allowed_country_codes` ne sert pas, le lien était créé et ne s'ouvrait par aucune voie. L'amendement d'ADR-0123 du 2026-12-26 est déjà écrit.

## Décision du porteur

> une invitation à partager (`delivery: share`) vers un numéro que `PhoneVerificationService::countryAllowed()` écarte est refusée en 422 à code sur `phone`, à la création comme au renouvellement par `share-link` et avant tout changement de jeton, sauf si un compte a déjà vérifié ce numéro ; l'écran donne le motif et propose l'invitation par e-mail ; le refus suit la configuration et tombe si l'indicatif s'ouvre ; la page d'acceptation lit `phone_country_not_allowed` à part de « numéro invalide » ; amendement d'ADR-0123 ; tests : `+33` partagé → 422 nommé, ancien lien intact après un renouvellement refusé ; numéro déjà vérifié par un compte → 201 ; `+221` → 201 ; textes en `fr` et `en`, texte français en `wo`

## Contrat de données

- `POST /api/agencies/{agency}/agents/invite` avec `delivery: share`, et `POST /api/invitations/{invitation}/share-link` : 422 `{code: "invitation.share_country_not_allowed", message, errors: {phone: […]}}`.

## Contraintes strictes (métier)

- Le refus précède toute écriture : ni ligne, ni profil brouillon, ni jeton changé.
- Il suit la configuration, et tombe si l'indicatif s'ouvre.
- Exception : un compte a déjà **vérifié** ce numéro.

## Delta à produire

- [x] Le refus dans `InvitationService`, à la création partagée et au renouvellement.
- [x] Texte `fr` et `en`, texte français en `wo`.
- [x] Tests : `IndicatifNonServiTest`, et le motif à l'écran pour le formulaire et « Repartager ».

## Critères d'acceptation

- [x] AC1 — `+33` partagé → 422 nommé sur `phone`, rien d'écrit ; `+221` → 201.
- [x] AC2 — Un renouvellement refusé laisse l'ancien lien intact.
- [x] AC3 — Un numéro déjà vérifié par un compte → 201, et ce compte accepte.
- [x] AC4 — L'administrateur lit le motif sous le téléphone, et envoie par e-mail depuis le même formulaire.

## Hors périmètre

- L'invitation envoyée par SMS à un tel numéro : TCK-3859 (P329.02).

## Notes d'implémentation

- L'API rend `code` **et** `errors.phone` : `useApiForm` ne pose un message sur un champ que par `errors`.
- La page d'acceptation lisait déjà `phone_country_not_allowed` à part depuis TCK-3789 : rien à y changer.
- Les deux tests du front étaient verts d'emblée : ils gardent le contrat, ils ne corrigent rien.
- Une « Relance » (`resend`) d'une ancienne invitation partagée l'envoie par SMS et lui retire le partage : elle reste ouverte, l'invité entrant alors par la voie de TCK-3859.
- Ablations : refus retiré à la création → 2 rouges ; au renouvellement → 1 rouge.
