---
id: TCK-3651
title: "L'octet nul est retiré de toute entrée ; un mot de passe qui en porte un est refusé, un webhook reste tel que reçu"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#1-authentification--compte-utilisateur"
  models:
    - "docs/models-spec.md#63-integrationwebhooklog-"
  adr:
    - "docs/adr/0051-lien-porteur-de-paiement-et-journal-des-webhooks.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-301--texte-reçu-avec-un-octet-nul-un-caractère-invisible-ou-de-lutf-8-invalide"
tags: [api, validation, securite, webhooks, pistes]
---

## Objectif utilisateur

Ce qu'une personne envoie est gardé en entier, et la personne prévenue l'est vraiment.

## Contexte

Réf : **P301.04** du fichier de pistes, `validé`. Critères accordés : V7 et V2. PostgreSQL coupe un texte à l'octet nul sans erreur, et refuse d'écrire un `jsonb` qui en porte un : l'avis d'une demande de contact ne partait pas, une recherche enregistrée rendait 500.

## Décision du porteur

> un middleware global, à côté de `TrimStrings`, retire l'octet nul de toute entrée, sauf des mots de passe, refusés en 422 clair, et des webhooks signés, laissés tels quels ; un message reçu par un webhook est nettoyé au moment de l'écrire ; tests : message, client et demande de contact → texte entier et avis envoyé, recherche enregistrée → 201, mot de passe → 422, signature d'un webhook intacte

## Hypothèses (mode sans humain)

- Les clés sont nettoyées comme les valeurs, et les brouillons d'assistant aussi : une clé à octet nul fait échouer un `jsonb` de même.
- « Des mots de passe » : `password`, `password_confirmation` et `current_password`, au premier niveau du corps. Tous les écrans qui en lisent un refusent l'octet, connexion et lien de partage compris.
- Tous les webhooks sont laissés tels quels, accusés SMS non signés compris : le chemin en décide.

## Delta à produire

- [x] `App\Http\Middleware\RetirerLOctetNul`, global, avant le trim ; `App\Support\OctetNul`.
- [x] `App\Rules\MotDePasseSansOctetNul`, dans `Password::defaults()` et sur les autres champs de mot de passe.
- [x] Messages WhatsApp du pont et du Radar : nettoyés à la lecture du corps signé.
- [x] Clé `validation.rules.password_null_byte` en `fr`, `en` et `wo` (texte français).

## Critères d'acceptation

- [x] Message, client, demande de contact : texte entier en base, l'agent a son avis.
- [x] Recherche enregistrée et brouillon : 201. URL et formulaire nettoyés comme le JSON.
- [x] Mot de passe à octet nul : 422 et son motif, à l'inscription, la réinitialisation, la connexion, le double facteur, les comptes connectés, la suppression du compte et le lien de partage.
- [x] Message WhatsApp signé : accepté, écrit en entier ; de même pour une réponse au Radar.
- [x] Recensement : toute route qui porte `webhook.journal` est laissée telle quelle.

## Notes d'implémentation

- Le middleware est global, donc joué avant la résolution de la route : il ne peut pas lire `webhook.journal`. D'où le test de recensement.
- Trois tests existants attendaient un 422 pour un octet nul dans un identifiant de modèle ou une date. L'octet retiré, `neuf\0junk` devient `neufjunk`, qui n'existe pas, et la date se lit juste : ils disent désormais cela. Les règles elles-mêmes gardent leurs tests unitaires.
- Ablations : middleware, 5 rouges ; exception des mots de passe, 7 ; règle, 7 ; lecture WhatsApp du pont, 1 ; du Radar, 1.
