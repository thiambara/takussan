---
id: TCK-3193
title: "Radar : la reprise d'un bien sous mandat attend la vérification de l'agence, au lieu de le faire quitter le public"
status: done
phase: P2
family: full
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
  adr:
    - "docs/adr/0079-la-publication-sous-mandat-takussan.md"
    - "docs/adr/0125-l-espace-pro-de-l-orientation-est-une-agence-verifiee-ensuite.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-265--publication-pour-lannonceur-et-mandat-du-radar"
tags: [api, web, radar, pistes, adr-0079, adr-0125]
---

## Objectif utilisateur

L'annonceur dont l'agence n'est pas encore vérifiée garde ses annonces en ligne, et sait pourquoi il ne peut pas les reprendre.

## Contexte

Réf : **P265.04** du fichier de pistes.

La reprise sous mandat déplaçait les biens vers l'agence de l'annonceur même si celle-ci, ouverte en libre-service, attendait
sa première vérification : les biens quittaient alors le public (ADR-0125 § 5), sans que rien ne le dise.

## Décision du porteur

> sous mandat, quand l'espace où iraient les biens attend sa première vérification (`Agency::awaitsFirstVerification()`), l'envoi du code et la confirmation refusent en 409 `radar.claim.space_unverified`, après la connexion exigée et avant tout SMS et toute lecture du code ; les biens restent en ligne sous mandat ; le texte suit celui de `spaceSuspended` : « Votre agence n'est pas encore vérifiée : vos annonces restent diffusées par Takussan pour votre compte, et vous pourrez les reprendre une fois votre agence vérifiée. » (« Your agency is not verified yet: your listings stay published by Takussan on your behalf, and you can take them back once your agency is verified. ») ; test : aucun SMS, code non consommé, biens inchangés, et rien de l'état de l'agence dit à un visiteur non connecté ; la page annonce cet état dès son ouverture, au titulaire connecté seulement, avec le même texte et sans bouton d'envoi du code ; rien n'en est dit au simple porteur du lien

## Contraintes strictes (métier)

- Le refus vient après la connexion exigée : l'état de l'agence ne se dit qu'à son titulaire.
- Une seule définition de l'attente : `Agency::awaitsFirstVerification()`.

## Delta à produire

- [x] `RadarMandateTakeBack::spaceUnverified()`, refus dans `RadarClaims::sendCode()` et `confirm()`, champ
  `account.space_unverified` de la page.
- [x] Page : état bloqué `spaceUnverified`, sans bouton ; messages (wolof : le texte français, à relire).
- [x] Tests dans `RadarMandateTakeBackTest` et `RadarClaimReception.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Envoi du code : 409 `radar.claim.space_unverified`, aucun SMS.
- [x] AC2 — Confirmation : même refus, code non consommé, biens inchangés.
- [x] AC3 — Visiteur non connecté : la connexion lui est demandée, rien ne lui est dit de l'agence.
- [x] AC4 — Titulaire connecté : la page affiche le texte à l'ouverture, sans bouton d'envoi du code.

## Hors périmètre

- Le même oubli hors mandat : P265.05.

## Notes d'implémentation

- La carte n'a pas de titre : le texte décidé dit déjà l'état, et un titre aurait été un texte non validé.
- Ablations, 1 rouge au moins chacune : page muette ; page bavarde envers un visiteur ; SMS envoyé ; code consommé ;
  page web muette ; code d'erreur non nommé.
