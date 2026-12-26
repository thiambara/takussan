---
id: TCK-3895
title: "Une écriture périme ses lectures par une seule table, et une garde le tient"
status: done
phase: P1
family: front
estimate: M
wave: null
created: 2026-12-26
updated: 2026-12-26
depends_on: []
blocks: []
spec_refs:
  features:
    - "docs/features.md#112-agence--équipe"
    - "docs/features.md#16-crm--relation-client"
  adr:
    - "docs/adr/0150-une-ecriture-perime-ses-lectures-par-une-table-des-cles.md"
  pistes:
    - "docs/plans/2026-10-15-pistes-d-amelioration.md#angle-323--page-relue-au-serveur-bloc-du-navigateur-resté-sur-létat-davant"
tags: [front, cache, pistes]
---

## Objectif utilisateur

Après un geste réussi sur un bien, un client, un bailleur ou l'agence, aucun bloc de l'écran ne reste sur l'état d'avant, et un écran neuf n'a pas à y penser.

## Contexte

Réf : **P323.06** du fichier de pistes. Premier des trois tickets de la décision. La table et le hook sont nés avec TCK-3885 à TCK-3891, qui ont corrigé les blocs relevés un par un ; il restait la famille « agence », les derniers appelants et la garde.

## Décision du porteur (déléguée)

> validé — option (a), ADR-0150 : une seule table des clés par famille d'objet (bien, client, bailleur, agence), construite sur les fabriques de clés existantes, lue par un seul hook qui enveloppe l'action serveur et `router.refresh()` ; une garde refuse une action d'écriture de ces familles appelée hors du hook ; dans un second ticket, les `useMutation` et `useApiMutation` de ces familles lisent la même table ; dans un ticket à part, `initialDataUpdatedAt` à l'heure de la lecture serveur pour `OwnersList` et `ServiceProvidersList` ; tests : chaque famille périme ses clés au succès, aucune à l'échec, aucune clé de la table sans lecteur

## Contraintes strictes (métier)

- Une écriture refusée ou qui lève ne périme rien et ne relit pas la page.
- Aucune requête de plus qu'il n'en faut : seules les lectures de la famille se périment, et seules celles à l'écran repartent.

## Delta à produire

- [x] Famille « agence » : la mise en service, le calcul d'un reversement, les réglages d'une facture.
- [x] Les contacts d'un bien, ses photos, les étiquettes d'un client, le logo, la fiche et le seuil de l'agence passent par `useEcriture`.
- [x] Une garde (test statique) refuse toute action d'écriture de ces familles appelée hors du hook ou passée en valeur, et tout module d'actions neuf qui relit une de ces pages sans être listé.
- [x] Un test de la table : chaque famille, succès, refus, exception, et un lecteur réel par clé.

## Critères d'acceptation

- [x] AC1 — Chaque famille périme ses clés au succès, aucune au refus, aucune quand l'action lève.
- [x] AC2 — Chaque clé de la table correspond à une lecture qu'un écran ou un hook réel lance.
- [x] AC3 — Une action d'écriture sortie du hook fait échouer la garde, qui nomme le fichier et l'action.

## Hors périmètre

- Les écritures qui partent par `useMutation` ou `useApiMutation` : TCK-3897.
- L'heure de la lecture serveur des listes amorcées : TCK-3899.
- `regenerateAgencyWatermarksAction`, qui répond avant que rien n'ait changé, et les intégrations de paiement, que seul le serveur lit : exceptées, raison écrite dans la garde.

## Notes d'implémentation

- La garde est un test Vitest, pas un script `check:*` : `package.json` et la CI sont fermés à l'agent, et la suite du front la joue déjà.
- Elle lit le texte sans analyseur : l'action doit être écrite dans les parenthèses d'un appel dont le nom vient de `useEcriture`. Six cas la tiennent, dont l'action nue et l'action passée en valeur.
- `relirePage: false` pour les photos et les étiquettes : leur action relit déjà la page. Pour la fiche de l'agence, l'écran relit après avoir posé sa nouvelle référence.
- Ablation : le dépôt du logo sorti du hook, puis `['dashboard-properties']` ajoutée à la table — chaque fois le test visé est rouge et nomme le coupable.
