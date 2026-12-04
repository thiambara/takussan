---
id: TCK-3088
title: "Opérateurs : la page dit « opérateur » pour trois niveaux, une table (niveau, double authentification, coopté par, connexion), les invitations en file, « Changer le niveau » comme un geste à part entière (motif, récapitulatif, second facteur), ni retrait ni changement sur sa propre ligne (décision 5a)"
status: done
phase: P1
family: front
estimate: S
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3070, TCK-3081]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#51-platformprofile-"
tags: [front, console, super-admin, comptes, operateurs, securite, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `super_admin` voit **qui a les clés de la console**, à quel niveau, avec quelle protection et qui les lui a données ; il fait d'un `support` un `super_admin` (ou l'inverse) **sans le retirer ni le réinviter**, en disant pourquoi ; il ne peut ni se retirer ni changer son propre niveau ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md#7-opérateurs--super-adminsuper-admins), chantier **H** ; décision **5a**, [ADR-0047](../../../adr/0047-niveaux-d-operateur-plateforme.md) amendé par TCK-3081).

## Contrat de données

Lit `GET admin/super-admins` enrichi par **TCK-3081** § 3 (`granted_at`, `granted_by`, `is_self`, plus `level`, `two_factor_enabled`, `force_2fa_at_first_login`, `last_login_at` existants ; invitations en attente). Écrit : `POST admin/super-admins/invite` (inchangé, niveau `viewer` par défaut), `…/invitations/{id}/resend`, `…/invitations/{id}/revoke`, `…/{user}/revoke` (motif, step-up), **`…/{user}/level`** (`{level, reason}`, step-up) — toutes par `avecGardeDoubleFacteur`.

Relevé du 2026-12-03 (à re-mesurer) : `app/(super-admin)/super-admin/super-admins/page.tsx` (436 : `SuperAdminsCooptationPage`, `RevokeOperatorButton`, `InvitationRow`, `TwoFactorBadge`), `components/super-admin/InviteSuperAdminModal.tsx`. **Re-mesuré** : l'API refuse déjà le retrait de soi (`platform.operator_self_revoke`, `SuperAdminCooptationService.php:253`) — l'audit le croyait ouvert ; ici, seul le bouton disparaît.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f09-operateurs&a=a` — écrans « Les opérateurs », « Dialogue « Inviter un opérateur » », « Dialogue « Changer le niveau de Pape Ndiaye » », « Sa propre ligne : ni retrait ni changement », « Aucune invitation en attente », « Niveau Support : réservé », « Niveau Lecture : réservé » — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre **« Opérateurs »**, sous-titre « Les personnes qui ont les clés de la console, à quel niveau, et avec quelle protection. » ; bouton **« Inviter un opérateur »**.
- **« Invitation en attente (n) »** au-dessus, comme une file (e-mail, invitée le, expire le / expirée, « Relancer », « Annuler l'invitation ») ; vide : « Aucune invitation en attente. ».
- **Table de 40 px** : Opérateur (initiales, nom, e-mail) · **Niveau** (pastille) · **Double authentification** (« active » ; « à configurer » en `warning`) · **Coopté par** (« Mariama Diallo · 14 sept. ») · Connexion · « ⋯ » (« Changer le niveau… », « Retirer… ») ; sur **sa propre ligne**, le menu dit « Ma double authentification » et « Ni retrait ni changement de niveau · On ne se retire pas soi-même : un autre super-administrateur le fait, et la console garde toujours au moins un super-admin. ».
- Pied : « 4 opérateurs · 2 super-admins. Cheikh Ba n'a pas configuré sa double authentification : la console lui demandera à sa prochaine connexion. ».
- Encart **« Ce que chaque niveau peut faire »** (trois colonnes, les aides `operatorLevels.*.hint`).
- **Inviter un opérateur** : « La personne reçoit un lien valable 7 jours, puis configure sa double authentification. » ; e-mail, prénom, nom, niveau en trois choix avec aide, **« Lecture » par défaut** ; « Envoyer l'invitation ».
- **Changer le niveau** : `RecapitulatifDuGeste` de [TCK-3070](TCK-3070-geste-de-plateforme-recapitulatif-puis-second-facteur.md) — « Changer le niveau de Pape Ndiaye », « Aujourd'hui : Support · coopté par Mariama Diallo le 14 sept. », « Nouveau niveau » (le niveau actuel marqué « (actuel) », non choisissable), phrase d'effet par niveau (« Super-admin : il pourra décider l'argent, la modération, les KYC et les réglages de la plateforme, et coopter d'autres opérateurs. »), « dès sa prochaine page ; ses sessions et sa double authentification restent valables. », « Aucun retrait, aucune nouvelle invitation : il garde son accès pendant le changement. Le changement, son motif et son auteur vont au journal. », « Motif (gardé au journal) », verbe « Passer en Super-admin » ; second facteur. Descendre un `super_admin` qui a une consultation ouverte : la phrase le dit (« Sa consultation en cours sera fermée. » — TCK-3081).
- **Téléphone** (lisible) : invitations puis opérateurs en lignes (nom, niveau, double authentification), **sans geste**.
- `<title>` « Opérateurs · Console Takussan ». Vocabulaire : plus de « Super-admins » pour la page, « Inviter un super-admin », « rôle », « 2FA ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Un second facteur vous sera demandé. » | « Un second facteur peut vous être demandé. » | exception de TCK-3070 (fenêtre de 10 min du step-up), reprise |
| Noms, dates, comptes | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Le geste avant le lien** : page réservée (`platform.operators.manage`) — « Réservé » pour `support` et `viewer`, **sans** « Inviter » (TCK-3037) ; `super-admins/page.tsx` et `InviteSuperAdminModal.tsx` quittent la liste d'exceptions de la garde à cliquet.
- **Ni retrait ni changement de niveau sur sa ligne** (`is_self`) : les deux gestes ne sont pas rendus ; l'API les refuse aussi (TCK-3081, `revokeOperator`).
- « Changer le niveau » n'est **pas** un retrait suivi d'une invitation : un seul appel à `…/level` ; le refus `platform.last_super_admin` se lit traduit dans le dialogue (« La console doit garder au moins un super-administrateur. »).
- **Pas de régression** (inventaire de l'audit) : niveau par défaut le moindre (« Lecture ») ; preuve de double facteur à l'invitation et au retrait ; retrait avec motif et phrase « RETIRER » ; « Relancer » sans confirmation ; « Annuler l'invitation » confirmée (« Le lien envoyé à … cessera immédiatement de fonctionner ») ; invitation expirée visible et relançable (TCK-367) ; pastilles de double authentification (« Actif », « En attente 2FA » devenus « active », « à configurer ») ; squelette, erreur avec « Réessayer » (panne seulement), vides par section ; toasts.

## Delta à produire

- [x] Page refaite : invitations en file, table, menu « ⋯ », encart des niveaux, vocabulaire « opérateur » ; dialogue d'invitation renommé ; dialogue « Changer le niveau » sur `RecapitulatifDuGeste`.
- [x] `generateMetadata` ou titre de page.
- [x] Références gelées de `console-f09-operateurs` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Sur la ligne `is_self: true` : ni « Retirer… » ni « Changer le niveau… » (DOM du menu) ; sur une autre ligne, les deux. Ablation : ignorer `is_self` → rouge.
- [x] AC2 — « Changer le niveau » de Pape Ndiaye (Support) : le récapitulatif nomme le niveau actuel et le coopteur **avant** tout appel ; « Passer en Super-admin » envoie **un** `POST …/level` avec `{level: "super_admin", reason}` et **aucun** appel à `…/revoke` ni `…/invite` (compte du double) ; sur 403 step-up, preuve puis rejeu unique.
- [x] AC3 — Le refus `platform.last_super_admin` se lit traduit dans le dialogue, qui reste ouvert ; aucun `message` brut d'API.
- [x] AC4 — La colonne « Coopté par » lit « Mariama Diallo · 14 sept. » ; un opérateur à double authentification non configurée lit « à configurer » et le pied le nomme.
- [x] AC5 — Le titre, le bouton et le dialogue d'invitation disent « opérateur » ; « super-admin » n'apparaît que comme **nom d'un niveau**.
- [x] AC6 — À 390, aucune action d'écriture n'est rendue ; `support` **et** `viewer` par URL : « Réservé », sans « Inviter un opérateur », zéro appel à `admin/super-admins`. Ablation : retirer la garde de page → rouge.
- [x] AC7 — Non-régression (inventaire de l'audit) : « Lecture » choisi par défaut à l'invitation ; invitation, relance d'invitation et retrait passent par la preuve de double facteur ; retrait avec motif et « RETIRER » ; « Annuler l'invitation » confirmée ; invitation expirée visible et relançable.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3088.json` : les sept écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque, état « Réservé » de TCK-3037), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table garde ses six colonnes ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le contrat d'API et l'amendement d'ADR-0047 (TCK-3081) ; la première activation d'un coopté (TCK-3040).
- Les opérateurs rangés par niveau (approche B) ; un geste « exiger la double authentification ».

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Page serveur (`generateMetadata` « Opérateurs · Console Takussan », `garderPageDeConsole`) → `components/admin/super/operateurs/` : `PageDesOperateurs` (invitations en file, table de six colonnes, menu « ⋯ », pied, encart des niveaux, téléphone en lecture seule), `InviterUnOperateur` (ex-`InviteSuperAdminModal`, « Lecture » par défaut), `ChangerLeNiveau` (`RecapitulatifDuGeste`, un seul `POST …/level`, refus codés traduits dans le dialogue). Brique : props `sousTitre` et `apres` (TCK-3088).
- Gestes : inviter, relancer, annuler, changer le niveau = sentinelle `super_admin` (routes sans geste) ; retirer = `platform.operators.manage`. **Écart au ticket** : la page reste gardée par la sentinelle de l'inventaire, pas par `platform.operators.manage` (le code fait foi). Les deux fichiers quittent le cliquet de `gestes-des-ecritures` (plafond 24 → 22).
- Tests : `operateurs/__tests__/operateurs.test.tsx` (20, harnais `rendre`/`doublerLApi`) absorbe les quatre fichiers d'avant (supprimés). Ablations rouges puis restaurées (md5) : `is_self` ignoré (AC1), garde de page retirée (AC6 support et viewer), écriture au téléphone (AC6), refus non traduit (AC3).
- « valable 7 jours » adossé à `InvitationService::DEFAULT_TTL_DAYS` (`promesses-de-delai`).
- Fidélité : 21 références gelées (`console-f09-operateurs`, a), fiche `fidelite/TCK-3088.json` (écarts acceptés : niveau et auteur de l'invitation non servis, chevron de niveau, « Relancer » la 2FA hors périmètre, connexion en date, « Fondatrice », prénom/nom, largeur 560). Relevés : écran 0 à 1440 46 conformes · 55 écarts · 26 absents · 6,6 % (base de dev sans invitation ni coopteur : décalage vertical de 74 px), Réservé support 1440 37/9/0 · 1,35 %, Lecture 1280 29/9/7 · 1,5 %, téléphone Lecture 0,58 %. Balayage 360 → 1440 : débord 0 partout (AC-F6). AC-F2/F4/F5 : à juger par la session sur une base qui porte une invitation.

### Fidélité (passe du 2026-12-03)

Dernier relevé, après la dernière modification, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9).

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| console-f09-operateurs a-0 · telephone | 14 | 15 | 8 | 10.44 % |
| console-f09-operateurs a-0 · bureau-1440 | 31 | 44 | 29 | 6.53 % |
| console-f09-operateurs a-0 · bureau-1280 | 31 | 44 | 29 | 7.01 % |
| console-f09-operateurs a-1 · telephone | 14 | 15 | 8 | 10.44 % |
| console-f09-operateurs a-1 · bureau-1440 | 31 | 55 | 37 | 88.19 % |
| console-f09-operateurs a-1 · bureau-1280 | 31 | 55 | 37 | 87.18 % |
| console-f09-operateurs a-2 · telephone | 14 | 15 | 8 | 10.44 % |
| console-f09-operateurs a-2 · bureau-1440 | 30 | 58 | 40 | 80.4 % |
| console-f09-operateurs a-2 · bureau-1280 | 30 | 58 | 40 | 78.39 % |
| console-f09-operateurs a-3 · telephone | 14 | 15 | 8 | 10.44 % |
| console-f09-operateurs a-3 · bureau-1440 | 31 | 48 | 30 | 8.4 % |
| console-f09-operateurs a-3 · bureau-1280 | 31 | 48 | 30 | 9.03 % |
| console-f09-operateurs a-4 · telephone | 14 | 15 | 8 | 10.44 % |
| console-f09-operateurs a-4 · bureau-1440 | 31 | 45 | 23 | 4.99 % |
| console-f09-operateurs a-4 · bureau-1280 | 31 | 45 | 23 | 5.32 % |
| console-f09-operateurs a-5 · telephone | 17 | 2 | 8 | 0.55 % |
| console-f09-operateurs a-5 · bureau-1440 | 24 | 7 | 10 | 1.35 % |
| console-f09-operateurs a-5 · bureau-1280 | 24 | 7 | 10 | 1.52 % |
| console-f09-operateurs a-6 · telephone | 14 | 3 | 10 | 0.58 % |
| console-f09-operateurs a-6 · bureau-1440 | 18 | 7 | 10 | 1.34 % |
| console-f09-operateurs a-6 · bureau-1280 | 18 | 7 | 10 | 1.51 % |

**Corrections de cette passe** : aucune correction de page dans cette passe.

**Écarts acceptés ou restants** :
- écarts déjà acceptés plus haut (niveau et auteur de l'invitation non servis, chevron, « Relancer », connexion en date…) ;
- écrans de dialogue (changer de niveau) : voile — écart de brique `Dialog`, zone de tête à 96 %.

**Écarts de brique signalés** (même écart sur toutes les pages de la famille ; non corrigés ici — coque et briques sont à la passe de la famille 8) :
- `PageDeConsole` : `space-y-6` (21,6 px) entre l'en-tête et le contenu, contre `pt-5` (18 px) des maquettes ; au téléphone, l'en-tête de page (titre, sous-titre, actions) est rendu alors que les maquettes téléphone n'ont que la barre du haut.
- `Button` `sm` / `default` dans la console : 28,8 px, rayon 9 px, filet, 12,6 px, contre `BoutonConsole` (32 px, rayon 7,2 px, 13 px). Les pages de la famille le surchargent au cas par cas (`h-[2rem] px-3 text-ui`) là où cette passe l'a touché.
- `PuceDeFiltre` taille `sm` : 28,8 px contre 30 px.
- `DataTable` : cellules en `text-sm` (12,6 px) contre 13 px ; en-têtes 10,8 px, graisse 500, sans capitales ni interlettrage, contre 11 px, 600, capitales, 0,05 em (déjà motivé par TCK-2688 pour la casse).
- `StatusBadge` : 10,8 px et 21,6 px de haut contre la pastille de 12 px et 22 px.
- Icônes lucide : trait 1,5 partout contre 2 dans les maquettes.
- `Dialog` / `RecapitulatifDuGeste` : boîte centrée verticalement sur un voile flouté, contre la boîte posée à 64 px du haut sur un voile sans flou — d'où 79 à 91 % de pixels différents sur tout écran de dialogue (la boîte elle-même se compare par ses ancres).
- Barre d'onglets du téléphone (coque) : entrées et onglet actif différents de la maquette de la page (« Menu » actif au lieu de l'entrée de la famille).

Rapports (rideau, côte-à-côte, différence) : `takussan-web/.fidelite/TCK-3088/<page>/a-<écran>-<appareil>/` (non versionné).

AC-F2 et AC-F3 restent ouverts : les écarts de brique ci-dessus ne se corrigent pas dans la page, et les « absents » viennent pour l'essentiel des données de dev. AC-F4 ouvert : zone hors seuil ou non déclarée (voir ci-dessus). AC-F5 : le tableau ci-dessus.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 31 conformes · 44 écarts · 6,35 % (avant : 31 · 44 · 6,53 %) ; a-0 téléphone 14 conformes · 15 écarts · 8,85 % (avant : 14 · 15 · 10,44 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés frais après la dernière modification de la page (outil `scripts/fidelite/fidelite.mjs`, fiche `TCK-3088.json` qui étend `TCK-3036.json`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9), contre les références gelées. Les écrans non listés ne sont pas reproductibles (motif plus bas).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| operateurs a-0 · telephone | 30 | 17 | 0 · 6 | 9,17 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| operateurs a-0 · 1440 | 78 | 40 | 15 · 9 | 3,6 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-0 · 1280 | 78 | 40 | 15 · 9 | 3,85 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-1 · telephone | 30 | 17 | 0 · 6 | 9,17 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| operateurs a-1 · 1440 | 77 | 52 | 17 · 14 | 88,41 | rail 97,89 · colonne 98,46 · tête de page 96,75 |
| operateurs a-1 · 1280 | 77 | 52 | 17 · 14 | 87,36 | rail 97,89 · colonne 98,46 · tête de page 96,78 |
| operateurs a-2 · telephone | 30 | 17 | 0 · 6 | 9,17 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| operateurs a-2 · 1440 | 75 | 56 | 16 · 16 | 80,59 | rail 97,89 · colonne 98,46 · tête de page 96,75 |
| operateurs a-2 · 1280 | 75 | 56 | 16 · 16 | 78,55 | rail 97,89 · colonne 98,46 · tête de page 96,77 |
| operateurs a-3 · telephone | 30 | 17 | 0 · 6 | 9,17 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| operateurs a-3 · 1440 | 78 | 44 | 16 · 9 | 5,22 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-3 · 1280 | 78 | 44 | 16 · 9 | 5,55 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-4 · telephone | 36 | 11 | 0 · 7 | 4,62 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| operateurs a-4 · 1440 | 78 | 38 | 13 · 7 | 3,9 | rail 0,09 · colonne 0,03 · tête de page 0 |
| operateurs a-4 · 1280 | 78 | 38 | 13 · 7 | 4,12 | rail 0,09 · colonne 0,03 · tête de page 0 |
| operateurs a-5 · telephone | 27 | 9 | 0 · 8 | 3,29 | en-tête 0,01 · onglets 0 · barre du haut 0,01 |
| operateurs a-5 · 1440 | 49 | 9 | 0 · 9 | 1,35 | rail 0,17 · colonne 0 · tête de page 0 |
| operateurs a-5 · 1280 | 49 | 9 | 0 · 9 | 1,52 | rail 0,17 · colonne 0 · tête de page 0 |
| operateurs a-6 · telephone | 22 | 9 | 0 · 9 | 3,29 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| operateurs a-6 · 1440 | 37 | 9 | 0 · 9 | 1,34 | rail 0,09 · colonne 0 · tête de page 0 |
| operateurs a-6 · 1280 | 37 | 9 | 0 · 9 | 1,51 | rail 0,09 · colonne 0 · tête de page 0 |

**État semé** (même fenêtre que TCK-3083) : invitation d'opérateur en attente pour `ndeye.sall@takussan.sn` (`super_admin`, `sent`, échéance à 5 jours). Écrans 0 à 3 relevés avec elle.

**Défauts corrigés** (`operateurs/PageDesOperateurs.tsx`, `operateurs/InviterUnOperateur.tsx`) : trait 2 des icônes (`UserPlus`, `MoreHorizontal`) ; « Envoyer l'invitation » à `md:px-3` (10,8 px) ; `text-xs` → `text-detail`.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : noms des opérateurs (alias de la fiche), dates de connexion.
- **2 · Brique** : écrans 1 et 2 (dialogues « Inviter », « Changer le niveau »), 78 à 88 % sous le voile de `ui/Dialog`.
- **4 · Choix assumé** (fiche `TCK-3088.json`, `ecarts_acceptes`) : niveau et auteur de l'invitation non servis ; pas de chevron sur la pastille de niveau ; pas de « Relancer » ; connexion en date, pas en durée relative.
- **5 · Appariement** : pastilles de niveau et d'état (`Super-admin`, `Support`, `Lecture`, `Active`) appariées à la cellule `td` de 40 px.

**AC-F3, absents restants et leur motif** : `lucide-chevron-down` et « Relancer » (motifs de la fiche), « lundi » (date relative, motif de la fiche), boîtes de pastilles (appariement), « Plus de gestes » sur la ligne de soi (le menu ne s'offre pas à soi-même, écran 3).

**Ce qui reste** :
- Téléphone, écrans 1 à 3 : les perturbations n'ouvrent ni dialogue ni feuille au téléphone, qui rend l'écran 0 (9,17 %). Ces relevés ne prouvent rien pour ces états.

**Écarts acceptés, par catégorie (BRIEF-CLOTURE)** — communs à la famille 9 :
- **2 · Brique partagée** : `ui/Dialog` (voile, position, largeur ; rail et colonne à 97-99 % sous le voile de tout écran de dialogue ou de menu en feuille) ; filet transparent de `Button` (ADR-0142 §3 : `bordure 0 → 1` sur tous les boutons) ; pastille d'état 22/12 (ADR-0142, amendement) contre les pastilles de la maquette ; `X` de fermeture du dialogue 14,4 contre 18 px.
- **3 · Encre opaque** (TCK-658) : entrées de la colonne `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : la cellule de table de la maquette (`td`, 40 px, sans fond) appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; les libellés de menu appariés à la largeur de la feuille (`largeur 269,2 → ~110 px`).

**Écarts de brique signalés, non corrigés ici** (fichiers interdits sans accord) :
- `PageDeConsole` : au téléphone, la tête de page (titre, sous-titre, actions) est rendue alors que la maquette n'a que la barre du haut. D'où un décalage d'environ 99 px de tout le contenu, et la quasi-totalité des écarts et absents au téléphone.
- `DebouncedSearchInput` : loupe 18 px trait 1,5 contre 15 px trait 1,75.
- `DataTable` : en-têtes 23,7 px de haut contre 36 px.
- `PuceDeFiltre` : 28,8 contre 30 px, interligne 18,6 contre 19,5 px.
- `ui/DropdownMenu` : entrées 12,6 contre 13 px, interligne 18 contre 19,5 px.
- `EmptyState` : description repliée sur deux lignes, sur une largeur différente.
- En-tête de détail : « Retour aux … » contre le fil « … » de la maquette (coque).

Rapports : `takussan-web/.fidelite/CLO09/TCK-3088/` (non versionné).

AC-F2 reste ouvert : écarts de brique, et téléphone non probant pour les écrans 1 à 3. AC-F3 coché : chaque absent porte son motif (liste ci-dessus). AC-F4 ouvert : zones à 97-98 % sous le voile des écrans 1 et 2 (catégorie 2, non masquées) ; ≤ 0,5 % partout ailleurs.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 44 → 48 écarts, 6,53 → 6,26 % ; a-0 · telephone : 15 → 17 écarts, 10,44 → 7,73 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : interlignes et trait des icônes ; téléphone 10,44 → 7,73 %. Apparus : couleur du texte de la colonne (catégorie 3, encre opaque). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f09-operateurs a-0) rail 0,09 %, colonne 0,03 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f09-operateurs a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %, coque · barre du haut (titre de la page) 0,01 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3088-*`.
