---
id: TCK-3185
title: "Radar : un STOP ou un refus par le lien s'entend encore après la purge de 90 jours"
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
    - "docs/adr/0143-le-radar-relance-une-reclamation-par-un-texte-fixe-qui-renvoie-le-meme-lien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-255--collecte-et-réclamations-du-radar"
tags: [api, front, radar, rgpd, i18n, pistes, adr-0143]
---

## Objectif utilisateur

L'annonceur qui répond STOP, ou refuse depuis son lien, n'est plus contacté, même si son numéro a déjà été effacé.

## Contexte

Réf : **P255.01** du fichier de pistes.

La purge efface le numéro d'un annonceur contacté et garde son empreinte. Le webhook ne cherchait que par le numéro, et
le lien rendait 410 sans rien enregistrer : la prochaine annonce de ce numéro le rendait de nouveau démarchable.

## Décision du porteur

> après la purge, un STOP reçu se rattache par l'empreinte du numéro, et un lien bien signé accepte encore le refus, et lui seul ; l'empreinte ne sert qu'à enregistrer ce refus, jamais à réafficher ni à rétablir le numéro ; tests : STOP et refus par le lien après la purge, puis une nouvelle annonce du même numéro naît `do_not_contact` (ADR-0143, amendement du 2026-12-23)

## Contraintes strictes (métier)

- Aucun autre message d'un numéro purgé n'est gardé.
- Le numéro ne revient jamais sur la ligne d'un annonceur qui a refusé.
- Aucun texte wolof neuf : la clé `wo` porte le texte français.

## Delta à produire

- [x] `RadarWhatsappInbox` : le STOP d'un numéro purgé, par `RadarAdvertiserDirectory::purgedWithoutRefusal()`.
- [x] `ClaimLinks::resolveForRefusal()` et le code `radar.claim.purged` (410) des autres routes du lien.
- [x] Page `/claim/{jeton}` : le refus reste offert quand le numéro est purgé.
- [x] Tests : `RadarWhatsappReplyTest`, `RadarClaimDeclineTest`, `ClaimLinksTest`, `RadarClaimReception.test.tsx`.

## Critères d'acceptation

- [x] AC1 — STOP reçu après la purge : `do_not_contact_at` posé, le numéro reste effacé.
- [x] AC2 — Refus par le lien après la purge : 200, même effet ; lire le lien ou demander un code rend 410.
- [x] AC3 — Une nouvelle annonce du même numéro naît `do_not_contact`.
- [x] AC4 — Un autre message reçu après la purge ne laisse rien.

## Hors périmètre

- Un lien expiré : il ne refuse pas, purge ou non (inchangé, TCK-2511). Le STOP par message reste ouvert.
- Un annonceur dont la ligne a disparu : il n'avait reçu aucun message.

## Notes d'implémentation

- **Le STOP d'un numéro purgé s'applique même avec `radar_whatsapp.auto_stop` éteint** : aucun opérateur ne pourrait
  trancher une réponse dont l'annonceur n'a plus de numéro.
- **Le code `purged` est neuf parce que la page en a besoin** : sous `revoked`, elle ne propose aucun refus. Elle
  reprend les textes de `revoked`, sans texte neuf.
- L'empreinte se cherche sous toutes les clés (`RadarPhone::hmacs()`), comme un refus déjà enregistré.
- Ablations, 1 rouge chacune : `withdrawn` → `revoked` sous le verrou ; tout message au lieu du STOP seul ; clé courante
  seule ; `resolve()` pour le refus ; état `purged` de la page.
