---
id: TCK-3109
title: "Un message secouru par SMS dit s'il est remis, refusé ou programmé pour le matin"
status: done
phase: P2
family: bug
estimate: M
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
tags: [api, front, messagerie, pont, sms, migration, pistes, adr-0132]
---

## Objectif utilisateur

L'agent dont le message est parti par SMS sait s'il est arrivé, s'il a été refusé, ou s'il attend la fin de la nuit.

## Contexte

Réf : **P253.09** du fichier de pistes, `validé`. Les accusés SMS ne mettaient à jour que
`notification_delivery_attempts` ; un SMS retenu par les heures calmes se disait « envoyé », et partait au matin
même après un STOP reçu dans la nuit.

## Décision du porteur

> les accusés SMS (poussés, tirés ou rejoués) s'appliquent aussi au relais du pont, retrouvé par fournisseur et identifiant (une colonne nullable neuve sur `message_relays`, avec son `down()`, si le fournisseur manque) : le relais devient `remis` ou `echec` ; un `echec` du dernier canal de l'ordre de repli n'écrit pas de second relais et ne réémet rien ; au départ différé d'un SMS du pont, l'opposition est relue : numéro opposé → rien ne part et le relais passe à l'état existant `non_envoye` ; sinon le relais prend l'identifiant, le fournisseur et l'heure réelle du départ, ou `echec` si l'envoi est refusé ; les SMS qui ne viennent pas du pont ne changent pas ; un SMS du pont retenu par les heures calmes prend un état propre, « programmé », dit à l'écran « Partira à la fin de la nuit », puis l'état réel de son départ (remplace la règle de TCK-2981 qui le comptait envoyé)

## Contraintes strictes (métier)

- Rien ne part vers un numéro qui a dit STOP, même par SMS, même programmé avant (ADR-0132, « Ce que ça interdit »).
- Un statut ne recule jamais : un `failed` après `remis` est ignoré.
- Un job rejoué ne renvoie pas un SMS déjà parti.

## Delta à produire

- [x] Migration `2026_12_23_310900_add_provider_to_message_relays` : `provider`, nullable.
- [x] `MessageRelay::STATUS_PROGRAMME`, `ResultatDEnvoi::PROGRAMME` et `fournisseur`.
- [x] `App\Services\Pont\Canaux\SuiviDesSms` : l'accusé, le départ différé, l'abandon.
- [x] `DeliveryAttemptUpdater`, `SendDeferredSmsJob` et `RelayerMessageAuPont` branchés dessus.
- [x] Écran : l'état `programme`, sans l'heure d'écriture.
- [x] Tests : `RelaisParSmsTest`, `PontDuMessage.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Accusé `delivered` → `remis` ; `failed` → `echec` sans second relais ni renvoi ; un accusé tiré vaut un poussé.
- [x] AC2 — L'identifiant d'un autre fournisseur ne vise pas le relais.
- [x] AC3 — À 23 h 30 : `programme`, sans `sent_at` ; à 6 h : `envoye`, identifiant, fournisseur et heure du départ.
- [x] AC4 — STOP dans la nuit : rien ne part, `non_envoye`.
- [x] AC5 — Départ refusé, ou job mort : `echec`.
- [x] AC6 — Un SMS différé qui ne vient pas du pont part comme avant.

## Hors périmètre

- Les relais SMS d'avant la migration n'ont pas de fournisseur : leurs accusés tardifs ne les retrouvent pas.
- Un lien d'action parti par SMS la nuit n'affiche « Lien envoyé » qu'à son départ réel ; dire « programmé » sur sa
  trace relève de P253.08.

## Notes d'implémentation

- Tant qu'il est programmé, le relais porte `differe:<uuid>` dans `provider_message_id` ; le contexte du SMS emmène
  cette référence dans le job, et l'envoi la remplace. Un job sans relais programmé (message supprimé dans la nuit,
  job rejoué) n'envoie rien.
- Un quota d'opérateur épuisé sans fournisseur suivant était lui aussi compté « envoyé » : c'est un `echec`.
- `RelaisSortantTest` dépendait du `.env` local et de l'heure (routeur sans fournisseur : échec le jour, « envoyé » la
  nuit) : `SceneDuPont` pose désormais le pilote `log`, celui de la CI.
- Ablations : accusé non transmis au pont → 4 rouges ; garde du dernier canal → 1 ; opposition non relue → 1 ;
  fournisseur ignoré → 1.
