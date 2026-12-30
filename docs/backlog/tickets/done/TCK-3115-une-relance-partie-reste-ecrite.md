---
id: TCK-3115
title: "Une relance de réclamation partie par l'API reste écrite, même si l'écriture échoue après l'envoi"
status: done
phase: P2
family: bug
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
    - "docs/adr/0081-le-radar-prospecte-par-l-api-whatsapp-sur-son-propre-numero.md"
    - "docs/adr/0143-le-radar-relance-une-reclamation-par-un-texte-fixe-qui-renvoie-le-meme-lien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-255--collecte-et-réclamations-du-radar"
tags: [api, radar, whatsapp, pistes, adr-0081, adr-0143]
---

## Objectif utilisateur

L'annonceur ne reçoit pas deux fois la même relance, et l'opérateur voit celle qui est partie.

## Contexte

Réf : **P255.06** du fichier de pistes, `retenu · autonome` (A1 : ADR-0081 § 3 écrit le comportement,
ADR-0143 § 5 l'étend à la relance).

`RadarClaimReminders::send()` appelle Meta dans la transaction, avant d'écrire la relance. Une écriture
qui lève défaisait tout : 500, aucune relance en base, et le clic suivant envoyait un second message.

## Contraintes strictes (métier)

- Meta n'est jamais rappelé pour un message qu'il a accepté, ou pu remettre.
- Un refus franc de Meta et le canal manuel n'écrivent toujours rien quand l'écriture échoue.
- Le journal ne porte ni le texte ni le numéro.

## Delta à produire

- [x] `RadarClaimReminders` : la relance partie est gardée, envoyée et `ambiguous`, avec l'identifiant de Meta.
- [x] Tests dans `RadarClaimReminderTest`.

## Critères d'acceptation

- [x] AC1 — Écriture défaite après un envoi accepté, ou ambigu (5xx) → 201, une ligne `ambiguous`, un seul
      appel à Meta ; le second clic rend `radar.claim_reminder.too_soon`.
- [x] AC2 — Erreur après la validation de la transaction → la relance écrite est rendue, pas doublée.
- [x] AC3 — Refus franc (502), ou écriture défaite du canal manuel (500) → aucune ligne.

## Hors périmètre

- Les accusés de livraison d'une relance et son jeton (P255.05, au porteur).
- Un processus tué entre l'appel et l'écriture : aucune ligne ne reste, comme pour le message d'accord.
- Deux clics simultanés : si l'écriture du premier est défaite, le second peut prendre le verrou avant le
  repli. Le message d'accord a la même fenêtre.

## Notes d'implémentation

- Écart voulu avec `RadarWhatsappOutreach::send()` : le repli ne rejuge pas les règles. Un STOP ou une
  prise en charge expirée entre-temps ferait taire un message déjà parti.
- Ablations : code d'origine → AC1 (deux cas) et AC2 rouges ; relecture de la ligne validée retirée → AC2
  rouge ; statut `ambiguous` retiré → AC1 rouge sur l'envoi accepté.
