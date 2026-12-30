---
id: TCK-3298
title: "La garde des lectures sous impersonation nomme ce qu'elle n'atteint pas, et lit un document et un dossier"
status: done
phase: P1
family: technique
estimate: S
wave: null
created: 2026-12-23
updated: 2026-12-23
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-276--gardes-tenues-par-une-liste-de-chemins-écrite-à-la-main"
tags: [back, tests, garde, impersonation, pistes]
---

## Objectif utilisateur

Qu'une lecture qui rend une pièce d'identité à un opérateur en impersonation fasse rougir la CI, au lieu de passer
parce que la garde ne l'a jamais atteinte.

## Contexte

Réf : **P276.07** du fichier de pistes. `ImpersonationReadSweepTest` ignorait toute réponse autre que 200 : 43 lectures
écartées et 54 jamais appelées, sans le dire. P276.03 est passée par là. La règle gardée est celle de
[ADR-0055](../../../adr/0055-impersonation-en-lecture-seule-sans-jeton-dans-la-page.md) § 3.

## Delta à produire

- [x] La liste exacte des lectures non atteintes, route par route, chacune avec sa raison ; elle remplace la liste des
      paramètres non remplis.
- [x] La cible porte un document ordinaire et une candidature avec sa pièce d'identité ; une route se lit pour chaque
      valeur d'un même paramètre.
- [x] Les lectures qui exigent une requête (relevés, calendrier, préremplissages…) la reçoivent.

## Critères d'acceptation

- [x] AC1 — Une route `GET` neuve que la garde n'atteint pas rougit avec son adresse ; une route atteinte et restée dans la liste aussi.
- [x] AC2 — `bookings/{booking}/dossier` et `documents/{document}` répondent 200 pendant le balayage.
- [x] AC3 — La fuite de P276.03 est vue ; inscrite dans `FUITES_TOLEREES`, elle rougira une fois corrigée.
- [x] AC4 — Aucun seuil ni code de production ne change.

## Hors périmètre

- La correction de P276.03, qui attend le porteur.
- Garnir la cible des fiches qui lui manquent encore (état des lieux, facture de prestataire…) : elles sont nommées.

## Notes d'implémentation

- 55 lectures restent non atteintes, nommées. Trois familles sont écartées par la règle et non par la liste : ce que le
  middleware refuse, `api/public/*`, et `api/auth/oauth/*`, dont le statut suit les clés posées sur la machine.
- Les deux recherches restent non atteintes à dessein : leur index n'existe que si un autre test du même processus
  l'a créé, et leur statut changerait donc d'une exécution à l'autre.
- Ablations, chacune remise : dossier retiré de la cible → rouge ; une ligne retirée de la liste → rouge avec la route ;
  `DocumentPolicy` qui refuse toute pièce → rouge (« ne fuient plus ») ; `DocumentPolicy` qui n'en refuse aucune → rouge.
