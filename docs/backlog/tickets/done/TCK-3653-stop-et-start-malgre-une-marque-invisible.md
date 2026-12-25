---
id: TCK-3653
title: "Une marque invisible autour de STOP, ARRÊT ou START n'empêche plus de les entendre, au pont comme au Radar"
status: done
phase: P1
family: bug
estimate: S
wave: null
created: 2026-12-25
updated: 2026-12-25
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#1-authentification--compte-utilisateur"
  models: []
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-301--texte-reçu-avec-un-octet-nul-un-caractère-invisible-ou-de-lutf-8-invalide"
tags: [api, whatsapp, consentement, radar, pistes]
---

## Objectif utilisateur

Une personne qui écrit STOP n'est plus contactée, même si son téléphone ajoute une marque qu'elle ne voit pas.

## Contexte

Réf : **P301.06** du fichier de pistes, `validé`. Critère accordé : V3. `STOP` suivi de U+FE0F, ou entre U+2068 et U+2069, laissait l'accord en place et créait un prospect.

## Décision du porteur

> les marques invisibles (`\p{Cf}`, `\p{Cc}`, sélecteurs de variante) sont retirées avant de comparer STOP, ARRÊT et START, dans une seule fonction pour le pont et le Radar ; tout autre texte reste un message ordinaire, « STOP 🛑 » compris ; tests : les formes mesurées coupent ou rouvrent l'accord, « stop svp » non ; spec : ADR-0132 § 3, écrite ou amendée par la session

L'amendement d'ADR-0132 est déjà écrit (2026-12-25).

## Hypothèses (mode sans humain)

- Un retour à la ligne et une tabulation sont dans `\p{Cc}`, mais se voient : ils restent des espaces, comme avant. « ST », retour à la ligne, « OP » n'est pas un STOP.
- Le Radar n'entend toujours que STOP. Une seule fonction lit le mot, chaque appelant garde ses mots : « Arrêt » au Radar reste une réponse que l'opérateur tranche.

## Delta à produire

- [x] `MotsDuConsentement::motSeul()`, appelée par `effet()` et par `RadarWhatsappInbox::isStop()`.

## Critères d'acceptation

- [x] Par le webhook signé du pont : six formes à marque invisible coupent ou rouvrent l'accord, sans message ni prospect.
- [x] « STOP 🛑 », « stop svp » entre deux marques et un mot coupé par un retour à la ligne restent des messages.
- [x] Le Radar entend STOP sous les mêmes formes.

## Notes d'implémentation

- Ablations : nettoyage retiré, 7 rouges ; exclusion des espaces de contrôle retirée, 2 rouges.
- La fonction commune replie les accents : le Radar entend donc aussi « stôp », ce qu'il ne faisait pas.
