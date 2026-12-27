---
id: TCK-3119
title: "L'état de remise d'une relance de réclamation suit les accusés de WhatsApp, et la fiche dit pourquoi elle n'est pas arrivée"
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
  models:
    - "docs/models-spec.md#110-radaroutreach-"
  adr:
    - "docs/adr/0081-le-radar-prospecte-par-l-api-whatsapp-sur-son-propre-numero.md"
    - "docs/adr/0143-le-radar-relance-une-reclamation-par-un-texte-fixe-qui-renvoie-le-meme-lien.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-255--collecte-et-réclamations-du-radar"
tags: [api, front, radar, whatsapp, pistes, adr-0081, adr-0143]
---

## Objectif utilisateur

L'opérateur du Radar voit si une relance de réclamation est arrivée, et sinon pourquoi.

## Contexte

Réf : **P255.05** du fichier de pistes.

`RadarWhatsappReceipts` ne cherche un accusé que dans `radar_outreaches`. Une relance envoyée par l'API reste
donc `accepted` pour toujours, même quand Meta dit qu'elle n'a pas été remise.

## Décision du porteur (déléguée)

> étendre `RadarWhatsappReceipts` aux relances de réclamation retrouvées par leur `provider_message_id`, avec les mêmes règles d'avancée que les messages d'accord ; ajouter à `radar_claim_reminders` une colonne nullable `provider_error_code`, et montrer dans l'historique de la fiche l'état de remise et le motif d'échec avec les libellés déjà employés pour les messages ; une relance non remise reste envoyée et compte toujours dans les deux permises, sans renvoi automatique ; reste : le rapprochement d'une relance ambiguë, sans identifiant, par un jeton commité avant l'appel (amendement d'ADR-0081), et le choix de rendre ou non une relance non remise

## Contraintes strictes (métier)

- Le statut d'une relance ne recule jamais ; rien ne remplace `failed` ni `read`.
- Un accusé ne touche ni `sent_at`, ni le nombre de relances, ni le message d'accord.
- Ni le texte de l'erreur de Meta ni le numéro n'entrent dans un journal.

## Delta à produire

- [x] Migration : `add_provider_error_code_to_radar_claim_reminders` (colonne nullable, `down()` qui la retire).
- [x] `RadarWhatsappReceipts` : les relances, par `provider_message_id`.
- [x] `RadarAdvertiserResource` : `provider_error_code` de chaque relance, `null` hors échec.
- [x] Fiche annonceur : état de remise et motif d'échec d'une relance, avec les libellés des messages.
- [x] Tests : `RadarWhatsappReceiptTest`, `RelanceReclamation.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Un accusé `failed` (131026) sur l'identifiant d'une relance la passe à `failed` avec son code, l'écrit
      au journal, et la fiche rend les deux.
- [x] AC2 — `sent`, `delivered`, `read` font avancer la relance ; en retard ou en double, ils ne la font pas reculer.
- [x] AC3 — Une relance non remise compte toujours : 1 sur 2, prochaine possible sept jours après.
- [x] AC4 — L'historique affiche « Non remis » et le motif d'un code connu ; rien pour une relance envoyée à la main.

## Reste à faire

> le rapprochement d'une relance ambiguë, sans identifiant, par un jeton commité avant l'appel (amendement d'ADR-0081), et le choix de rendre ou non une relance non remise

## Hors périmètre

- L'ouverture du canal : le gabarit `reclamation.v1` n'a toujours pas de nom.

## Notes d'implémentation

- Un accusé arrivé avant la fin de la transaction d'envoi trouve une relance pas encore écrite, et il est
  ignoré comme identifiant inconnu. Le message d'accord, écrit avant l'appel, n'a pas cette fenêtre. Elle se
  ferme avec le jeton commité avant l'appel (« Reste à faire »).
- Ablations : relances non cherchées (code d'origine) → 3 tests rouges ; filtre du canal retiré → la relance
  manuelle est touchée ; garde `failed` de la ressource retirée → le code sort hors échec ; `EtatDeRemise`
  absent de l'historique → 3 cas rouges sur le front.
