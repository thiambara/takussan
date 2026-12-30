---
id: TCK-4013
title: "Le code d'effacement dit son vrai canal, et la borne des SMS par lien dit son délai"
status: done
phase: P3
family: applicatif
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
    - "docs/models-spec.md#1-user"
  adr:
    - "docs/adr/0033-le-telephone-verifie-est-un-identifiant-de-connexion.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-339--refus-que-lapi-connaît-déjà-avant-létape-coûteuse"
tags: [back, front, compte, signature, sms, pistes]
---

## Objectif utilisateur

La personne sait où chercher son code, et quand en redemander un.

## Contexte

Réf : **P339.07** du fichier de pistes. Un compte sans adresse recevait son code d'effacement par SMS, alors que l'API et l'écran annonçaient un e-mail. Par lien, le sixième SMS de l'heure rendait un 503 sans délai. ADR-0033, amendement du 2026-12-26, point 3.

## Décision du porteur

> le code d'effacement rend son canal réel et la destination masquée, et l'écran, bouton compris, suit ce canal ; par lien, la borne des SMS se lit sur la clé réellement comptée (le numéro), avant d'émettre un code, et refuse en 429 `action_link.sms_limit_reached` avec `Retry-After`, que l'écran dit ; les bornes ne changent pas ; tests : compte sans e-mail → SMS annoncé, numéro masqué, aucun « e-mail » ; compte avec e-mail → e-mail masqué ; sixième envoi par lien → 429 et délai, aucun code émis ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- `CodeDeConfirmation::voie()` : le canal et la destination masquée, lus aussi par l'envoi.
- `GET /api/auth/me/deletion-request/step-up` : la voie, avant l'envoi ; le `POST` la rend aussi.
- `SmsChannel::secondsBeforeCriticalSms()` et `refuserAuDelaDeLaBorneSms()` acceptent un numéro ; `ActionLinkController::sendCode()` rend 429 `action_link.sms_limit_reached`.
- Dialogue de suppression : textes par e-mail, par SMS, ou sans canal connu.
- Tests : `AccountDeletionStepUpTest`, `SignatureParLienTest`, `AccountDeletionSection.test.tsx`, `SignatureParLien.test.tsx`.

## Critères d'acceptation

- [x] Compte sans e-mail → `channel: sms`, numéro masqué, aucun « e-mail » dans la réponse ni à l'écran, bouton compris.
- [x] Compte avec e-mail → `channel: mail`, adresse masquée.
- [x] Lecture du canal en échec → l'écran ne nomme aucun canal, puis suit celui de l'envoi.
- [x] Sixième envoi par lien dans l'heure → 429, `Retry-After`, aucun code émis : le cinquième signe encore.
- [x] L'écran du lien dit le délai et tient le bouton jusque-là.

## Hors périmètre

- Les bornes elles-mêmes.
- Le code de « Comptes connectés », dont l'écran ne nomme aucun canal.

## Notes d'implémentation

- Le bouton nomme le canal avant l'envoi : il fallait une lecture de plus, plutôt qu'une seconde copie de la règle côté front.
- La borne d'un envoi routé se compte par numéro, celle d'un envoi au compte par compte : la mesurer sur le compte laissait le 503.
- Les textes `wo` déjà écrits qui nomment l'e-mail n'ont pas bougé (le wolof est en pause) ; les clés de l'écran ont été déplacées sous `codeParEmail`, leur valeur gardée, sauf la phrase « code envoyé » par e-mail, neuve, donc en français.
- Ablations : contrôle de la borne retiré, ou lu sur le compte → rouge ; SMS ignoré par `voie()` → 2 rouges ; écran figé sur l'e-mail → 3 rouges.
