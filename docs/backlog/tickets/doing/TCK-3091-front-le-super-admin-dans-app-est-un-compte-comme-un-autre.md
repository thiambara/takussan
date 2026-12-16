---
id: TCK-3091
title: "Front — dans `/app`, le super-admin est un compte comme un autre : persona `plateforme` retiré, cas super-admin des pages retirés"
status: doing
phase: P1
family: applicatif
estimate: M
wave: null
created: 2026-12-16
updated: 2026-12-16
depends_on: [TCK-3090]
blocks: []
spec_refs:
  features:
    - docs/features.md#21-authentification--comptes
    - docs/features.md#22-rôles--permissions
  models: []
tags: [front, navigation, super-admin, porteur]
---

## Objectif utilisateur

Que le menu et les pages de `/app` d'un super-admin soient ceux de son profil actif — client sans profil
d'agence —, l'entrée « Console plateforme » restant le chemin vers la vue de toutes les agences
([ADR-0144](../../../adr/0144-le-super-admin-n-a-la-vue-plateforme-que-dans-la-console.md) § 4).

## Delta

1. `resoudrePersona` ne rend plus `plateforme` ; la disposition, les onglets de rapports et les priorités
   « À traiter » du persona disparaissent.
2. Les pages et composants de `/app` qui ouvraient un écran, un champ ou un sélecteur d'agence au seul motif
   du rôle `super_admin` le perdent (création de bien, baux, modération, finances, facturation, rapports…).
3. L'entrée « Console plateforme » (`acces-console.ts`, TCK-610) et la console elle-même ne changent pas.

## Critères d'acceptation

- [x] Un super-admin sans profil d'agence reçoit le persona `client` et son menu ; aucune entrée d'agence
      (biens, clients, modération, rapports) n'y figure ; « Console plateforme » y figure.
- [x] Un super-admin avec un profil d'admin d'agence actif reçoit exactement le menu d'un admin d'agence.
- [x] Aucun fichier de `src/app/(dashboard)` ni de `src/components` hors console ne teste le rôle
      `super_admin` pour ouvrir un écran ou un champ (`le-role-super-admin-n-ouvre-rien-dans-app.test.ts`,
      prouvé par ablation).
- [x] `npm run lint`, `npx tsc --noEmit` et les tests de navigation verts.
