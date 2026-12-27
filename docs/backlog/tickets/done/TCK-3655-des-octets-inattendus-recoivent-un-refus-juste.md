---
id: TCK-3655
title: "Slug, relevé bancaire et corps JSON : un octet inattendu reçoit un refus juste, plus un 500 ni un faux motif"
status: done
phase: P2
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: [TCK-3649, TCK-3651]
blocks: []
spec_refs:
  features:
    - "docs/features.md#1-authentification--compte-utilisateur"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-301--texte-reçu-avec-un-octet-nul-un-caractère-invisible-ou-de-lutf-8-invalide"
tags: [api, validation, pistes]
---

## Objectif utilisateur

Quand un envoi ne peut pas être lu, la personne apprend pourquoi, au lieu d'une erreur du serveur ou d'un motif faux.

## Contexte

Réf : **P301.07** du fichier de pistes, `validé`. Critères accordés : V7 et V2.

## Décision du porteur

> 404 pour un slug à octet nul ; mot de passe à octet nul → 422 clair, à l'inscription comme à la réinitialisation ; relevé illisible → « Ce fichier contient des caractères illisibles. Réexportez-le en CSV. » ; 400 avec un code pour un corps JSON illisible, hors webhooks (P301.02) ; couper par caractères entiers au front ; un test par ligne ; texte français en `wo`

## Hypothèses (mode sans humain)

- Le code du 400 est `request.body_unreadable`. Il s'applique au groupe `api`, jamais à une lecture ni à un corps vide.
- « Slug » vaut pour toute route publique qui en porte un, pas seulement l'agence et l'agent.
- Le message du relevé ne remplace le refus de type que pour un fichier nommé `.csv`, `.txt` ou `.ofx`. Un PDF garde « doit être un fichier csv, txt, ofx ».

## Delta à produire

- [x] `Route::pattern('slug', …)` : l'octet nul ne correspond à aucune route.
- [x] `App\Rules\ReleveLisible`, avant `mimes`, à l'import et à l'aperçu.
- [x] `App\Http\Middleware\RefuserLeJsonIllisible`, après la langue et la maintenance.
- [x] Mot de passe : livré par TCK-3651, qui le teste à l'inscription et à la réinitialisation.
- [x] Clés neuves en `fr`, `en` et `wo` (texte français).

## Critères d'acceptation

- [x] `agencies/…%00x`, `agents/…%00x` et `properties/…%00x` : 404, que le début du slug existe ou non.
- [x] Relevé CSV à octet nul, fini par `0x1A`, ou en UTF-16 sans marque : le message demandé, à l'aperçu et à l'import.
- [x] Corps JSON illisible : 400 et son code, rien d'écrit ; un émoji entier passe ; les webhooks gardent leur propre refus.

## Reste à faire

Couper par caractères entiers le titre proposé de « Noter un engagement » : `NoterUnEngagement.tsx` coupe par `slice(0, TITRE_MAX)`, qui peut laisser une moitié d'émoji. La garde des pistes refuse qu'un lot de deux familles touche l'API et le front. Depuis ce ticket, un tel corps reçoit le 400 au lieu d'un faux motif. Le correctif tient en une ligne : retirer du titre coupé une première moitié d'émoji restée en fin de texte.

## Hors périmètre

Une demande de contact envoyée en **formulaire** avec un octet hors UTF-8 rend toujours 500. Le constat le dit, la décision n'en parle pas, et le front envoie du JSON.

## Notes d'implémentation

- PDO coupe un paramètre à l'octet nul : `agencies/dakar-immo%00x` rendait 200 et la fiche `dakar-immo`. Le 500 mesuré ne venait que d'un slug inconnu. La règle est donc au routeur, avant toute requête.
- Ablations : motif de route, 1 rouge ; règle du relevé, 1 ; middleware, 1 ; son exception des webhooks, 17.
