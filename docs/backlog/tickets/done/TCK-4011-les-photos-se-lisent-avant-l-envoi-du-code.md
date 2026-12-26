---
id: TCK-4011
title: "Les photos de l'état des lieux se lisent avant l'envoi du code de signature"
status: done
phase: P2
family: back
estimate: S
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#19-état-des-lieux--inventaires"
  models:
    - "docs/models-spec.md#24-inventory-"
  adr:
    - "docs/adr/0098-le-locataire-signe-l-etat-des-lieux-sur-place-par-code-sms.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-339--refus-que-lapi-connaît-déjà-avant-létape-coûteuse"
tags: [back, etat-des-lieux, signature, sms, pistes]
---

## Objectif utilisateur

Un signataire ne reçoit pas de code pour une signature que la photo perdue rend impossible.

## Contexte

Réf : **P339.04** du fichier de pistes. `sign()` lisait les photos avant de consommer le code, mais aucun des deux envois de code ne les lisait. ADR-0098, amendement du 2026-12-26.

## Décision du porteur

> les photos de l'état des lieux se lisent avant d'émettre le code de signature, sur place comme par lien, par le même `empreintes()` et avec le même 503 si le disque est en panne ; photo absente → 422 `inventory.photo_missing` sans code envoyé ; par lien, la pièce n'est pas nommée avant la preuve ; la signature relit toujours les photos ; amendement d'ADR-0098 ; tests, sur les deux voies : photo retirée → 422, aucun SMS ; par lien, aucun nom de pièce dans la réponse ; photo perdue entre le code et la signature → refus comme aujourd'hui ; textes en `fr` et `en`, texte français en `wo`

## Delta à produire

- `InventorySignatureService::sendOnsiteCode()` : `empreintes()` avant l'émission.
- `ActionLinkController::sendCode()` : `PhotosDeLEtatDesLieux::exigerSansNommerLaPiece()`, même code sans la pièce.
- Texte `inventory.photo_missing_unnamed` en `fr` et `en`, français en `wo`.
- Tests : `InventoryPhotoPerdueTest`, `SignatureParLien.test.tsx`.

## Critères d'acceptation

- [x] Photo retirée, sur place → 422 `inventory.photo_missing`, pièce nommée, aucun SMS.
- [x] Photo retirée, par lien → 422, même code, aucun nom de pièce dans la réponse, aucun SMS, lien intact.
- [x] Disque en panne, sur les deux voies → 503 `inventory.photos_unavailable`, aucun SMS.
- [x] Photo perdue entre le code et la signature → refus sans consommer le code, comme avant.
- [x] Photo remise → le code part, sans délai de renvoi à attendre.

## Hors périmètre

- La signature, qui relit toujours les photos.

## Notes d'implémentation

- Le contrôle vient après les refus peu coûteux (verrou, délai, numéro) : il lit chaque fichier.
- Les paramètres d'une `ApiError` sortent dans la réponse : la version sans pièce relève une erreur neuve au lieu de seulement changer le texte.
- Ablations : contrôle retiré sur place → rouge (202) ; refus par lien relancé tel quel → rouge, la pièce est nommée.
