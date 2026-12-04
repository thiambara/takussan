---
id: TCK-3082
title: "Comptes, tout de suite et sans API : la fiche d'agence ne s'ouvre plus sur un onglet refusé, un refus ne se lit plus « Aucun membre rattaché » ni en squelette sans fin, l'abonnement n'est plus un formulaire pour la Lecture, « Impersonifier » disparaît là où l'API refusera"
status: done
phase: P1
family: front
estimate: S
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037]
blocks: [TCK-3084, TCK-3087]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, console, super-admin, comptes, geste-avant-le-lien, non-fuite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Sans attendre les pages refaites : un associé en `viewer` ne lit plus qu'une agence de 21 personnes « n'a aucun membre », ni une panne KYC sur l'onglet d'arrivée, ni un abonnement qui ne charge jamais ; un `super_admin` n'ouvre plus un dialogue d'impersonation, motif et « CONSULTER » retapés, pour s'entendre refuser parce que la cible est un opérateur ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md), chantier **C** et ses « Correctifs qui n'attendent pas de maquette » marqués (C)).

**Tranché à la rédaction** : C est transversal et n'a pas de page propre ; ses correctifs vivent ici pour partir « tout de suite », comme TCK-3073 pour la Santé. TCK-3084 (fiche d'agence) et TCK-3087 (utilisateurs) reprennent ensuite ces écrans au pixel **sans défaire** ces gardes (leurs AC les reprennent).

## Contrat de données

Aucun endpoint neuf. **Re-mesurer** chaque ligne citée (relevé du 2026-12-03).

- `components/admin/super/agency-detail.tsx:146` : onglet par défaut `'kyc'` pour tous les niveaux ; `:157` `useQueries` lit détail, santé, équipe, biens **et KYC** sans regarder le niveau ; `:254-260` `AgencyTeamTab` reçoit `teamQuery.data?.data ?? []` et n'apprend jamais le refus (403 `platform.ability_missing` du `viewer`).
- `components/billing/AdminAgencySubscriptionPanel.tsx:68` : squelette tant que `subscriptionQuery` **ou** `plansQuery` charge ; `GET admin/plans` est refusé au `viewer` (route sans geste) ; `:103` « Clore l'abonnement » sans geste ni confirmation.
- `app/(super-admin)/super-admin/users/page.tsx:365` : « Impersonifier » filtré par le seul geste, jamais par l'objet ; l'API refuse ensuite `target_self`, `target_operator`, `target_inactive` (`ImpersonationService.php:46-48`).

Gestes lus par `usePeutAgir` (TCK-3037) : `platform.kyc.view` (KYC), `platform.users.view` (Équipe), `super_admin` (écrire l'abonnement, lire les plans), `platform.users.impersonate`.

## Direction UX / Artistique

Pas de maquette propre (correctifs) ; les libellés suivent `?p=console-f09-agence&a=a` (écrans « Niveau Lecture · Abonnement en consultation », « Niveau Support · Équipe ») — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).

- **Onglets de la fiche filtrés par geste** : un onglet que le niveau ne lit pas **n'est pas rendu** (ni grisé) et sa requête **ne part pas**. Onglet par défaut = le premier lisible dans l'ordre actuel (`super_admin` : KYC ; `support` : Abonnement ; `viewer` : Abonnement) ; un `?tab=kyc` donné à un `support` retombe sur l'onglet par défaut, sans erreur.
- **Équipe** : sur erreur, l'état de `PageDeConsole` (TCK-3037) — « Réservé » sur 403, gris « momentanément indisponible · Réessayer » sur une panne ; « Aucun membre rattaché. » seulement sur une liste **réussie** et vide.
- **Abonnement pour qui ne l'écrit pas** : résumé en lecture (plan, statut, période, commission, quotas, dérogations) et la phrase « Consultation seule : les changements d'abonnement reviennent aux super-administrateurs. » ; ni `admin/plans` lu, ni « Modifier les dérogations », « Changer de plan », « Clore ».
- **« Impersonifier »** n'est rendu que si la ligne n'est **ni** l'opérateur connecté, **ni** un opérateur (rôle `super_admin` ou niveau d'opérateur lu dans la ligne), **ni** un compte non `active`. **Tranché à la rédaction** : la ligne ne porte pas aujourd'hui le niveau d'un opérateur `support` ou `viewer` (seul `super_admin` figure dans `roles`, `attachRoleRows`) ; ce ticket masque sur ce que la ligne dit (soi, `super_admin`, non `active`), sans deviner, et le refus `impersonation.target_operator` restant se lit traduit dans le dialogue. Le filtre complet vient avec TCK-3087, qui lit `can_impersonate` de TCK-3081 et retire le geste de la liste (décision 4a).
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

## Contraintes strictes (métier)

- **Le geste avant le lien** (ADR-0142 § 2) : aucun onglet, bouton ou requête dont le geste manque ; la garde s'ajoute au refus de l'API, jamais à sa place.
- **Non-fuite** : la requête d'un onglet refusé n'est **pas émise** (compte du double d'API), pas seulement masquée.
- **Pas de régression** : `?tab=` partageable (P168.05) ; panneaux chargés à la demande ; « ← Retour aux agences » avec la requête de la liste (TCK-1742) ; bande de modération filtrée par geste ; « Voir tout » de l'équipe vers `/users?agency=…` (rendu seulement si `/users` est ouvert au niveau, inventaire TCK-3035) ; dialogue d'impersonation inchangé (durée, lecture seule, motif ≥ 10, « CONSULTER »).

## Delta à produire

- [x] `agency-detail.tsx` : onglets et requêtes filtrés par geste, onglet par défaut lisible, erreur d'équipe lue.
- [x] `AdminAgencySubscriptionPanel.tsx` : mode lecture sans `admin/plans` pour qui n'est pas `super_admin`.
- [x] `users/page.tsx` : « Impersonifier » filtré par objet.
- [x] Tests (harnais `rendre` / `doublerLApi()`, TCK-3010).

## Critères d'acceptation

- [x] AC1 — `viewer` sur `/super-admin/agencies/1` : onglets « Abonnement », « Biens », « Transactions » seulement ; **zéro** appel à `…/kyc` et `…/team` (`await api.auRepos()`). Ablation : retirer le filtre → le compte d'appels rougit.
- [x] AC2 — `viewer`, `?tab=team` : onglet par défaut rendu, jamais « Aucun membre rattaché. ». `support`, équipe en 500 : état gris « momentanément indisponible » et « Réessayer » ; équipe vide réussie : « Aucun membre rattaché. ».
- [x] AC3 — `viewer` sur l'onglet Abonnement : le résumé se rend (pas de squelette après résolution de `subscription`), aucun appel à `admin/plans`, aucun des trois boutons d'écriture. `super_admin` : les trois boutons, comme avant.
- [x] AC4 — `super_admin` sur `/super-admin/users` : aucune ligne « Impersonifier » sur sa propre ligne, sur une ligne `super_admin`, sur un compte `blocked` ; présente sur une locataire active.
- [x] AC5 — Le refus `impersonation.target_operator` (double d'API) se lit traduit dans le dialogue, sans `message` brut ni « Réessayer ».

**Fidélité** : sans objet (correctifs sans écran propre ; la fiche est gelée par TCK-3084).

## Hors périmètre

- L'Aperçu, la bande « À décider », l'historique, l'équipe en table (TCK-3084) ; l'impersonation sur la fiche (TCK-3087).
- « Nouvelle agence » masquée hors `super_admin` : déjà dans TCK-3037 (AC4), non refait ici.
- Les pages réservées (passages, KYC, opérateurs, demandes de droits) : la garde de page de TCK-3037 les rend « Réservé ».

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Fiche d'agence** (`agency-detail.tsx`) : chaque onglet porte le geste de SA route ; non rendu et requête non émise (`enabled`) sans lui. Défaut = premier lisible ; `?tab=` refusé → défaut. Équipe derrière `EtatDeLecture` (403 « Réservé », panne grise « Réessayer », vide seulement sur succès). « Voir tout » filtré par le geste de la page visée (`/users` : `platform.users.view` ; `/properties` : `super_admin`).
- **Abonnement** : hors `super_admin`, résumé + « Consultation seule… », `admin/plans` non lu, aucun des trois gestes d'écriture (la confirmation de « Clore » existait déjà, TCK-3080).
- **Utilisateurs** : « Impersonifier » masqué sur soi, `super_admin`, `who` d'opérateur, non `active`. Le dialogue traduit `impersonation.target_{self,operator,inactive}` par le front (`superAdmin.pages.users.impersonateRefusal.*`).
- **Preuves** : `agency-detail.geste.tck-3082.test.tsx` (9), `impersonation-par-objet.tck-3082.test.tsx` (2), un cas viewer dans `agency-detail.apercus.tck-2007`. Ablations rouges puis md5 restauré : filtre des onglets, `enabled` des requêtes, `enabled` des plans + mode lecture, erreur d'équipe, « Voir tout », chacune des quatre règles d'objet (une par une), table de refus du dialogue.
- **Écarts au ticket (le code fait foi)** : KYC jugé sur la sentinelle `super_admin`, pas sur `platform.kyc.view` (`agencies/{id}/kyc` ne déclare aucun geste). La ligne porte maintenant `who` (TCK-3081) : un opérateur `support`/`viewer` est masqué aussi, en lisant la ligne et sans rien deviner. Les numéros de ligne cités par le ticket avaient bougé.
- Deux tests du panneau (TCK-2222, TCK-3080) rendus sous `avecGestes` (super_admin) : hors fournisseur, tout est refusé.
