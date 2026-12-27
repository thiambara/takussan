---
id: TCK-3113
title: "La fenêtre WhatsApp part de l'heure du message, le lien montre le créneau, le bouton « Accepter » est entier"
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
    - "docs/features.md#17-communication--messagerie"
  models:
    - "docs/models-spec.md#134-messagerelay-"
  adr:
    - "docs/adr/0132-le-pont-whatsapp-et-sms-relaie-le-fil-et-les-liens-d-action-font-un-geste.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-253--pont-whatsapp-et-sms-et-liens-daction"
tags: [api, front, messagerie, pont, whatsapp, pistes, adr-0132]
---

## Objectif utilisateur

L'agence n'écrit pas un texte libre que Meta refusera, le prestataire voit l'heure qu'il accepte, et la personne
invitée lit un bouton entier, dans sa langue.

## Contexte

Réf : **P253.12** du fichier de pistes, `validé`. La fenêtre de 24 h partait de l'heure de réception du webhook ; la
projection d'une intervention taisait son créneau ; le bouton de l'invitation, coupé à 20 caractères, suivait la
langue de la requête.

## Décision du porteur

> trois points : dater la fenêtre de 24 h par l'horodatage du fournisseur, borné à maintenant et sans jamais reculer ; rendre `scheduled_at` dans la projection de l'intervention du lien d'action ; bouton de l'invitation « Accepter » en français et « Accept messages » en anglais, dans la langue du destinataire ; reste : la sortie « Créer mon mot de passe » d'un compte sans e-mail (V2, au porteur), et la phrase d'ADR-0132 sur les canaux mobiles, corrigée par la session

## Contraintes strictes (métier)

- La fenêtre ne s'ouvre jamais au-delà de 24 h après maintenant, et un message plus ancien livré après ne la réduit pas.
- La projection reste sans adresse exacte, téléphone ni montant (ADR-0132 § 5).

## Delta à produire

- [x] `MessageEntrant::envoyeLe()` ; `sent_at` du relais entrant, `last_inbound_at`, `ServiceWindow`, `etatsDesNumeros`.
- [x] `GestesParLien::projection` : `scheduled_at` de l'intervention.
- [x] `lang/*/pont.php` : « Accepter » ; `langue` dans le contexte d'envoi du pilote.
- [x] Page du lien : un créneau passé ne part pas avec l'acceptation.

## Critères d'acceptation

- [x] AC1 — Un message daté d'il y a deux jours n'ouvre rien ; daté d'il y a 2 h, la fenêtre finit dans 22 h.
- [x] AC2 — Un horodatage futur est borné à maintenant ; absent, l'heure de réception vaut.
- [x] AC3 — Le lien d'une intervention rend son créneau, et l'accepter le garde.
- [x] AC4 — Agent en français, destinataire en anglais : « Accept messages » ; l'inverse : « Accepter ».

## Reste à faire

- la sortie « Créer mon mot de passe » d'un compte sans e-mail (V2, au porteur), et la phrase d'ADR-0132 sur les canaux mobiles, corrigée par la session

## Hors périmètre

- Le bouton du gabarit `pont_invitation`, soumis à Meta sous « Accepter les messages »
  (`docs/deploiement/actions/2026-11-19-ouvrir-le-pont-whatsapp.md`) : il se change chez Meta, pas dans le code.
- Le wolof : le texte français, comme le reste du fichier.

## Notes d'implémentation

- Pas de colonne neuve : `sent_at` était nul sur un relais entrant. Les relais d'avant gardent `created_at` par
  `COALESCE`, que la rétention des numéros lit déjà.
- Rendre le créneau réveillait un refus : la page le renvoie, et la route exige `after:now`. Un créneau dépassé aurait
  bloqué l'acceptation par lien ; la page part alors sans lui, et l'heure rangée ne bouge pas.
- `SceneDuPont::texte()` datait ses messages de 2025 : elle les date de maintenant.
- Ablations, un rouge chacune : relais non daté, borne retirée, recul permis, langue non transmise, libellé long,
  projection sans créneau, créneau passé renvoyé.
