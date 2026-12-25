---
id: TCK-3602
title: "Google et Facebook : détachés à la réinitialisation d'une adresse jamais vérifiée, puis visibles et gérés dans la sécurité du profil"
status: done
phase: P2
family: parity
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
    - "docs/models-spec.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-296--connexion-et-rattachement-par-google-et-facebook"
tags: [auth, oauth, security, profile, pistes]
---

## Objectif utilisateur

Une personne qui reprend son compte par « mot de passe oublié » n'y laisse pas entrer celui qui l'avait ouvert avec son adresse ; et chacun voit quels comptes Google et Facebook ouvrent le sien, en lie un, en détache un.

## Contexte

Réf : **P296.06** du fichier de pistes. Un compte né de Facebook avec l'adresse d'un autre gardait son accès après la réinitialisation. Rien ne disait à personne qu'un compte social ouvrait le sien, et rien ne permettait d'en lier ou d'en détacher un. ADR-0033, amendement du 2026-12-25, points 3 et 4.

## Décision du porteur

> (1) à la réinitialisation du mot de passe, `google_id` et `facebook_id` sont détachés si l'adresse n'était pas vérifiée avant elle, et la personne en est avertie ; (2) ensuite, un écran « Comptes connectés » dans la sécurité du profil : voir, lier et détacher, sous la preuve déjà demandée aux gestes sensibles, détacher étant refusé si c'est la dernière voie d'entrée ; livrables séparément, dans cet ordre ; tests : le parcours du constat → l'ancien accès refusé ; adresse vérifiée → conservé ; dernière voie → refus ; spec : ADR-0033, écrite ou amendée par la session

## Contrat de données

- `GET /api/auth/me/linked-accounts` : `accounts[] {provider, configured, linked, removable}`, `proof` (`password`, `code` ou `null`), `two_factor_required`.
- `POST …/code` (202) : le code à l'adresse, ou au numéro vérifié ; `linked_accounts.no_channel`, `linked_accounts.password_expected` (422).
- `POST …/{provider}/redirect` (preuve) : `redirect_url`.
- `POST …/{provider}` (`code`, `state`) : lie ; `linked_accounts.taken`, `linked_accounts.already_linked` (409).
- `DELETE …/{provider}` (preuve, 204) ; `linked_accounts.last_way_in` (409).
- Preuve refusée : 403 `linked_accounts.proof_invalid` ou `linked_accounts.two_factor_invalid`.
- Code de notification `account.social_unlinked` (cloche et e-mail).

## Contraintes strictes (métier)

- La preuve est celle de la suppression du compte : le mot de passe s'il est connu, sinon un code ; le second facteur en plus quand il est actif. Le serveur choisit.
- Une voie d'entrée compte si la porte l'accepte aujourd'hui : mot de passe choisi et adresse, numéro vérifié et connexion par téléphone ouverte, autre compte social lié et configuré.
- Hors de cet écran, aucun compte social ne se rattache à un compte existant (ADR-0033).
- Un `state` de liaison ne vaut que pour le compte qui l'a demandé, et n'ouvre pas de session ; un `state` de connexion ne lie rien.

## Delta à produire

- [x] (1) `ComptesSociaux::detacherApresReinitialisation`, appelé par `PasswordResetController`.
- [x] (2) `LinkedAccountController`, `ComptesSociaux::{detachable,lier,detacherSurDemande}`, `CodeDeConfirmation` tiré de `DeletionStepUpService`, `LinkedAccountCodeNotification`.
- [x] (2) `ComptesConnectesSection` dans la sécurité du profil ; le proxy mène le retour du fournisseur à `/app/profile/security/linked-accounts/{provider}` quand ce navigateur est parti lier.

## Critères d'acceptation

- [x] AC1 — Adresse non vérifiée, mot de passe réinitialisé : `google_id` et `facebook_id` vidés, la personne avertie ; le même profil Facebook → 409, aucune session.
- [x] AC2 — Adresse vérifiée avant : conservé, aucun avis.
- [x] AC3 — Lier sous preuve, puis entrer par ce compte ; l'adresse du compte ne change pas.
- [x] AC4 — Détacher sous preuve ferme cette entrée ; la dernière voie → 409, et l'écran n'offre pas le geste.
- [x] AC5 — Compte social déjà pris, ou fournisseur déjà lié → 409, rien ne change.

## Hors périmètre

- Un avis à la personne quand un compte est lié ou détaché depuis l'écran : la décision ne le demande qu'à la réinitialisation. Les deux gestes sont journalisés (`social_linked`, `social_unlinked`).
- `email_verified_at`, qui reste nul après une réinitialisation.

## Notes d'implémentation

- Le fournisseur n'a qu'une adresse de retour, que le proxy refuse à une session ouverte. Un cookie `oauth_liaison`, posé au départ et effacé au retour, l'envoie vers la page qui finit la liaison ; l'empreinte du `state` (TCK-3351) reste comparée.
- Piège : un refus de `state` et un refus de Google rendent le même 422. Sans réseau doublé, le test du `state` d'un autre compte restait vert une fois la garde retirée.
- `consumeCode` efface aussi le délai de renvoi : les envois restent bornés par `throttle:account-deletion-step-up`, partagé avec la suppression du compte.
- Le détachement se juge sous verrou de ligne : deux détachements en même temps se verraient chacun une autre voie. Ce verrou n'a pas de test de concurrence.
- Ablations : l'appel à la réinitialisation → 2 rouges, sa condition → 1 ; possession → 4 ; dernière voie, compte déjà lié, second facteur, code à usage unique, compte du `state`, fournisseur du `state`, préfixe du `state` → 1 chacun ; au front, dernière voie, marque de liaison, `state` reconnu → 1 chacun.
