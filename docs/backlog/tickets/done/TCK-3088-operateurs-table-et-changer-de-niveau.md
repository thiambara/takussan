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
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôture, 09b, briques, coque gelée) : voir l'historique git.

Relevés frais de tous les écrans de la fiche, après la dernière modification de la page : outil `scripts/fidelite/fidelite.mjs`, `releve` en série (`--attente 2500`), puis `compare` contre les références gelées. La fiche `TCK-3088.json` étend `TCK-3036.json`. Appareils : téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9). Front `localhost:3001`, API `:8002`. Les états absents de la base de dev sont semés dans des lignes NEUVES, sous le verrou `semis`, puis annulés : différence des tables après annulation limitée à `jobs` et `scheduled_task_runs` (le planificateur), plus les lignes `activity_log` « consultation de données personnelles » que la lecture d'une fiche écrit (comportement du produit, non semé). Les états vides passent par `--fixtures` (lecture BFF réécrite), les chargements par un perturbateur qui retient la lecture puis `resetQueries`. Rapports : `takussan-web/.fidelite/CLO3/TCK-3088/` (non versionné).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| operateurs a-0 · telephone | 30 | 17 | 0 · 6 | 8,01 | en-tête 0,01 · onglets 0,45 · barre du haut 0,01 |
| operateurs a-0 · 1440 | 83 | 35 | 15 · 9 | 4,2 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-0 · 1280 | 83 | 35 | 15 · 9 | 4,43 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-1 · telephone | 30 | 17 | 0 · 6 | 8,01 | en-tête 0,01 · onglets 0,45 · barre du haut 0,01 |
| operateurs a-1 · 1440 | 82 | 47 | 17 · 14 | 19,3 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-1 · 1280 | 82 | 47 | 17 · 14 | 21,09 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-2 · telephone | 30 | 17 | 0 · 6 | 8,01 | en-tête 0,01 · onglets 0,45 · barre du haut 0,01 |
| operateurs a-2 · 1440 | 80 | 51 | 16 · 16 | 11,52 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-2 · 1280 | 80 | 51 | 16 · 16 | 12,39 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-3 · telephone | 30 | 17 | 0 · 6 | 8,01 | en-tête 0,01 · onglets 0,45 · barre du haut 0,01 |
| operateurs a-3 · 1440 | 83 | 39 | 16 · 9 | 5,56 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-3 · 1280 | 83 | 39 | 16 · 9 | 5,85 | rail 0,09 · colonne 0,04 · tête de page 0 |
| operateurs a-4 · telephone | 30 | 17 | 0 · 6 | 8,01 | en-tête 0,01 · onglets 0,45 · barre du haut 0,01 |
| operateurs a-4 · 1440 | 84 | 32 | 13 · 7 | 3,53 | rail 0,09 · colonne 0,03 · tête de page 0 |
| operateurs a-4 · 1280 | 84 | 32 | 13 · 7 | 3,7 | rail 0,09 · colonne 0,03 · tête de page 0 |
| operateurs a-5 · telephone | 27 | 9 | 0 · 8 | 3,29 | en-tête 0,01 · onglets 0 · barre du haut 0,01 |
| operateurs a-5 · 1440 | 49 | 9 | 0 · 9 | 1,35 | rail 0,17 · colonne 0 · tête de page 0 |
| operateurs a-5 · 1280 | 49 | 9 | 0 · 9 | 1,52 | rail 0,17 · colonne 0 · tête de page 0 |
| operateurs a-6 · telephone | 22 | 9 | 0 · 9 | 3,29 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| operateurs a-6 · 1440 | 37 | 9 | 0 · 9 | 1,34 | rail 0,09 · colonne 0 · tête de page 0 |
| operateurs a-6 · 1280 | 37 | 9 | 0 · 9 | 1,51 | rail 0,09 · colonne 0 · tête de page 0 |

États : base de dev (opérateurs Takussan SuperAdmin, support, lecture, une invitation). a-1 (« Inviter un opérateur ») et a-2 (« Changer le niveau ») par perturbateur ; a-3 et a-4 sur la même liste. Téléphone : références a-0 à a-4 identiques ; un relevé, copié.

**Défauts corrigés** : aucun dans cette passe.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : noms, dates, ordre des opérateurs (Support et Lecture permutés), « (vous) » qui suit la longueur du nom de l'opérateur connecté, invitation sans niveau ni auteur (non servis).
- **2 · Brique** : dialogues (a-1, a-2 : 11 à 21 % sous le voile de `ui/Dialog`, largeur 400 contre 640) ; « Relancer » et « Annuler l'invitation » en boutons `ghost` de la brique (32 px) contre liens texte.
- **4 · Choix assumé** (`## Livraison`, fiche) : niveau et auteur de l'invitation non servis, chevron de niveau, « Relancer » la double authentification hors périmètre, connexion en date, prénom et nom séparés dans le dialogue, largeur 560 ; description du niveau affichée dans la ligne (« Consulte la console… »).
- **5 · Appariement** : « Ce que chaque niveau peut faire » apparié à toute la largeur de la carte ; courriel saisi dans le champ de la maquette contre champ vide.

**AC-F3** : chevrons de niveau (`## Livraison`) ; « lundi » (date de connexion, donnée) ; motif commun pour le reste.

**AC-F4** : toutes les zones ≤ 0,5 % sur les 21 relevés.

**Écarts acceptés communs à la famille** (ADR-0142, « La coque gelée (2026-12-04) », cités et non rouverts) :
- **2 · Brique partagée** : `ui/Dialog` (voile, position — position résolue, lot fidélité 5 —, largeur ; rail, colonne et tête de page à 75-99 % sous le voile de tout dialogue, feuille ou visionneuse) ; filet transparent de `Button` (`bordure 0 → 1` ; résolu, lot fidélité 5) ; pastille d'état 22/12 ; `X` de fermeture 14,4 contre 18 px ; trait 2 contre 1,9 des icônes lucide ; `EmptyState` et `EtatDeLecture` (icône, largeur de la description ; `EmptyState` résolu, lot fidélité 5).
- **3 · Encre opaque** (TCK-658) : entrées de la colonne et icônes de la barre du téléphone `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : cellule `td` de 40 px de la maquette appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; libellés appariés à un homonyme d'une autre région (en-tête de colonne et libellé de dialogue, puce et ligne) ; écrans du téléphone sans `ligne …` déclarée côté maquette (`AM ligne …`).

**AC-F3 — absents, motif commun** : « Aller au contenu principal » (lien d'évitement `sr-only` du produit, absent des maquettes) et « Service dégradé » (pastille de la colonne quand le courrier de dev est en repli, état de l'environnement) sont absents de la maquette sur tous les écrans. Le fil « … » de la maquette contre « Retour aux … » du produit est l'en-tête de détail de la coque (ADR-0142, coque gelée). Tout autre absent est nommé ci-dessous avec sa catégorie.
