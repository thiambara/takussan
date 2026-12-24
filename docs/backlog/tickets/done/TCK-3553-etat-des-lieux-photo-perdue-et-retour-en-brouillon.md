---
id: TCK-3553
title: "État des lieux : les photos se lisent avant chaque signature, et le personnel remet en brouillon tant que les deux parties n'ont pas signé"
status: done
phase: P1
family: bug
estimate: M
wave: null
created: 2026-12-24
updated: 2026-12-24
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
  adr:
    - "docs/adr/0098-le-locataire-signe-l-etat-des-lieux-sur-place-par-code-sms.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-289--lire-un-fichier-absent-ou-illisible-sur-le-disque-des-médias"
tags: [inventory, signature, medias, back, front, pistes]
---

## Objectif utilisateur

L'agent dont une photo d'état des lieux est perdue l'apprend avant la signature, avec le nom de la pièce, et peut reprendre le dossier au lieu de le laisser signé d'un seul côté.

## Contexte

Réf : **P289.02** du fichier de pistes. Les photos n'étaient lues qu'à la seconde signature : une photo perdue rendait 500 à chaque essai, après avoir consommé le code SMS, et rien ne ramenait l'état des lieux en arrière.

**Décision du porteur** : « (1) toutes les photos se lisent à la soumission et avant chaque signature, avant de consommer le code SMS : photo absente → refus codé qui nomme la pièce, panne du disque → 503 qui invite à réessayer, jamais 500 ni empreinte du vide ; (2) « Remettre en brouillon », pour qui peut déjà modifier l'état des lieux dans l'agence ouverte, et seulement tant que les deux parties n'ont pas signé : la signature posée est effacée, son signataire averti, et le geste journalisé avec l'auteur et la signature retirée ; les deux parties signent ensuite de nouveau ; les deux points se livrent ensemble ; tests : photo absente, disque en panne puis revenu avec le même code, retour en brouillon par le personnel 200, par une partie 403, signé des deux côtés 409 ; spec : ADR-0098, écrite ou amendée par la session »

L'ADR-0098 porte déjà l'amendement (2026-12-24, « photos lues d'abord, et retour en brouillon »).

## Contrat de données

- `POST /api/inventories/{inventory}/return-to-draft` → l'état des lieux ; 403, 409 `inventory.cannot_return_to_draft`.
- `submit`, `sign` et `POST /api/a/{token}` : 422 `inventory.photo_missing` (`params.rooms`), 503 `inventory.photos_unavailable`.
- `abilities.return_to_draft` sur la fiche.

## Direction UX / Artistique

Un geste secondaire de la fiche, confirmé ; la confirmation dit que la signature posée sera effacée, seulement s'il y en a une.

## Contraintes strictes (métier)

- L'empreinte figée ne change pas de calcul.
- Aucune photo ne se remplace sous une signature.
- Le journal ne garde ni le tracé, ni le numéro, ni l'IP de la signature retirée.

## Delta à produire

- [x] `App\Services\Inventory\PhotosDeLEtatDesLieux`, lu par `submit`, `sign` et l'empreinte figée.
- [x] Le code d'un lien d'action essayé par `sign`, après les photos.
- [x] `InventoryPolicy::returnToDraft`, `InventoryService::returnToDraft`, route, `abilities.return_to_draft`.
- [x] Avis `inventory.signature_withdrawn`, événement du fil `inventory.returned_to_draft`, journal `inventory_returned_to_draft`.
- [x] Front : geste « Remettre en brouillon » et sa confirmation.
- [x] Tests : `InventoryPhotoPerdueTest`, `InventoryRetourEnBrouillonTest`, `CloturesDesObjetsTest`, `InventoryDetail.retour-en-brouillon.tck-3553.test.tsx`.

## Critères d'acceptation

- [x] AC1 — Photo absente → 422 qui nomme la pièce, à la soumission et à chaque signature, sur un disque qui lève comme sur un disque qui rend `null`.
- [x] AC2 — Disque en panne → 503 ; revenu, le même code signe, sur place comme par lien.
- [x] AC3 — Retour en brouillon par le personnel : 200, signature effacée, signataire averti, journal ; les deux parties signent de nouveau.
- [x] AC4 — Par le locataire, le bailleur, une autre agence ou depuis un autre espace : 403.
- [x] AC5 — Signé des deux côtés : 409, rien n'est effacé.

## Hors périmètre

- **Un état des lieux contesté** ne revient pas en brouillon : la décision vise un état des lieux « à moitié signé », et ce geste effacerait la contestation d'une partie. Il reste sans issue, comme avant.
- **Un bien sans agence** n'a pas de personnel : son bailleur ne peut pas remettre en brouillon.
- La section « État des lieux » de `docs/features.md`, à compléter par `/sync-specs`.

## Notes d'implémentation

- **Hypothèse** : « qui peut déjà modifier l'état des lieux » comprend le bailleur du bien, que la décision refuse pourtant (« par une partie 403 ») ; l'ADR dit « le personnel ». La règle est donc le personnel de l'agence du bien, dans l'espace ouvert. Un membre du personnel qui est aussi le bailleur garde le geste.
- Le lien d'action essayait son code avant d'appeler le service : `sign` reçoit maintenant une fermeture, qu'il appelle une fois les photos lues.
- Une photo vide compte comme absente : son empreinte serait celle du vide.
- Une signature faite pour le compte du bailleur avertit le membre du personnel qui l'a posée, s'il est encore de l'agence. L'auteur du retour n'est pas averti de son propre geste.
- L'événement du fil éteint l'attente de signature : sans lui, une partie restait « à vous » sur un brouillon.
- Ablations, au moins un rouge chacune : photos lues après les codes (4), soumission sans lecture (1), panne prise pour une absence (4), absence non refusée (4), droit de modifier au lieu du personnel (1), sans avis (2), signatures gardées (2), état non jugé (5), sans événement du fil (1) ; front, geste lu sur `update` (3).
