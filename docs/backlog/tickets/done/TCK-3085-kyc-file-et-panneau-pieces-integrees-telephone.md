---
id: TCK-3085
title: "KYC, le geste urgent : la file et la décision côte à côte avec les pièces dans le panneau (vignettes, visionneuse de deux pièces), « attend depuis », file « Expirent sous 30 j » et « Prévenir l'agence », « Vérifier » qui dit sa conséquence, et au téléphone liste → dossier → barre de décision (décisions 1a et 3b)"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3080]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#42-kycdossier-"
tags: [front, console, super-admin, comptes, kyc, telephone, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Une agence qui a déposé ses pièces est **décidée dans la journée**, y compris le soir **au téléphone** depuis l'alerte « un KYC attend depuis 3 jours » : on lit les pièces sans quitter la console, on compare le gérant sur le RCCM et la CNI côte à côte, on sait ce que « Vérifier » déclenche, et l'on voit venir les dossiers qui vont expirer ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md#4-kyc--super-adminkyc), chantier **B** et la part KYC du chantier **A** ; décisions **1a** — la décision KYC est la seule porte de la vérification — et **3b** — la file garde le côte à côte).

## Contrat de données

Lit `GET admin/kyc` enrichi par **TCK-3080** § 5 (`filter[status]`, `filter[expiring_within]=30`, `meta.counts`, `waiting_since`, `documents_count`/`documents_required`, `shared_identifiers`) et `GET admin/kyc/{dossier}` ; écrit `POST admin/kyc/{dossier}/verify`, `…/reject` (motif ≥ 5), `…/remind` (TCK-3080). Les pièces se lisent par les liens signés de 15 min (TCK-1024 ; `KycDocumentController` sert déjà en `inline`) — **re-mesurer** comment le front les obtient et les rafraîchit, la visionneuse réemploie `components/files/PdfViewer.tsx` pour un PDF et une `<img>` pour une image.

Relevé du 2026-12-03 (à re-mesurer) : `app/(super-admin)/super-admin/kyc/page.tsx` (214), `components/admin/super/kyc-queue.tsx` (444 : `KycQueueTable`, `KycDecisionPanel`, `KycEcheance`), `lib/queries/super-admin-coque.ts` (`requeteFileKyc`, `submitted` par défaut, compte partagé avec l'accueil et la colonne).

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f09-kyc&a=a` — écrans « À instruire · Keur Immo Mbour ouvert », « Le dossier (téléphone : écran du dossier) », « Visionneuse d'une pièce », « Vérifier : la conséquence en une ligne », « Rejeter : le motif déplié », « Expirent sous 30 j · prévenir l'agence », « Décidé ailleurs pendant la lecture », « Rien à instruire », « Chargement », « Niveau Support : réservé », « Niveau Lecture : réservé », bureau et téléphone — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « KYC », sous-titre « Les dossiers d'identité des agences. Une agence est vérifiée quand son KYC l'est, et seulement alors. » ; onglets de file **« À instruire · n » · « Expirent sous 30 j · n » · « À compléter · n » · « Décidés »** (comptes de `meta.counts`, état dans l'URL).
- **Bureau** : table (Agence, Pièces « 3/3 pièces », **« Attend depuis »** en ocre au-delà de 48 h, Échéance) à gauche, plus ancien d'abord ; **panneau de décision** à droite : agence (→ fiche), RCCM, NINEA, avis d'identifiants partagés (« NINEA déjà porté par Teranga Résidences »), **pièces en vignettes** avec leur échéance, « Côte à côte : RCCM et pièce du dirigeant · comparez le nom du gérant » (visionneuse de deux pièces), puis **la barre de décision collante** (forme commune avec TCK-3086) : « Rejeter » · « Vérifier ».
- **« Vérifier »** ouvre le récapitulatif d'une ligne : « Vérifier Keur Immo Mbour ? » — « Keur Immo Mbour **deviendra vérifiée** : elle pourra publier et être reversée. » ; si l'agence est suspendue : « … deviendra vérifiée ; sa suspension reste en place. » (garde de TCK-3080) ; un identifiant partagé se rappelle (« ⚠ NINEA déjà porté par Teranga Résidences : vous avez vérifié ce point. »).
- **« Rejeter »** déplie le motif (« Motif (5 caractères au moins) ») avec des **motifs fréquents en jetons** (« Pièce illisible », « Nom différent du RCCM », « Pièce expirée », « NINEA incohérent ») qui préremplissent le champ, et le motif précédent s'il existe. Le champ n'est **pas** affiché avant le choix « Rejeter ».
- **Expirent sous 30 j** : ligne « La pièce du dirigeant expire le 5 déc. 2026, dans 12 jours. », « Par e-mail et dans l'espace de l'agence · dernier rappel automatique : … » et **« Prévenir l'agence »** (`remind`) ; refus « trop tôt » traduit.
- **Décidé ailleurs** : bandeau d'information (pas rouge) « Ce dossier vient d'être décidé par Cheikh Ba à 14:05 : vérifié. », la file se rafraîchit.
- **Téléphone (conçu)** : liste de dossiers en lignes (« 3/3 pièces · attend depuis 3 j ») → **écran du dossier** (même route, `?dossier=<id>`, en-tête « ← Keur Immo Mbour ») → vignettes → **visionneuse plein écran** avec « 1 / 3 » → **barre collante en bas** « Rejeter » / « Vérifier » (boutons ≥ 44 px), récapitulatif en feuille du bas. Aucun défilement horizontal, aucun nouvel onglet.
- `?dossier=<id>` ouvre le dossier au bureau comme au téléphone (cible de « Examiner le KYC » de TCK-3083 et de la bande de TCK-3084). `<title>` « KYC · Console Takussan ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Nom du gérant identique sur le RCCM et la pièce du dirigeant » (contrôle affiché) | absent | donnée : aucune comparaison n'est calculée ; l'opérateur compare dans la visionneuse — **tranché à la rédaction** |
| Noms, pièces, dates | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Une seule forme de décision KYC** (1a) : la décision ne vit que dans cette page ; la fiche d'agence y mène et retire `KycReviewPanel` (TCK-3084, qui porte cette garde). La barre de décision de ce ticket est la forme que la fiche n'a plus.
- **Le geste avant le lien** : page réservée (`platform.kyc.view`) — « Réservé » sans tuiles à 0 ni « Réessayer » pour `support` et `viewer` (TCK-3037) ; `kyc-queue.tsx` quitte la liste d'exceptions de la garde à cliquet par `<Geste>` sur ses trois mutations.
- **Vérifier** ne part qu'après le récapitulatif ; un second clic pendant l'envoi ne renvoie rien.
- **Pas de régression** (inventaire de l'audit) : statut dans l'URL et page ; compte « À instruire » partagé avec l'accueil et la colonne (même clé de cache) ; repli « Agence supprimée (#id) » ; échéance par pièce et du dossier (« Échue le … — à renouveler ») ; « Seul un dossier soumis peut être instruit. » ; refus traduits (décision prise ailleurs, pièce obligatoire manquante) et file rafraîchie ; **changer de dossier vide le motif** (garde de test existante) ; liens signés rafraîchis avant expiration (TCK-1024) ; états squelette, erreur avec « Réessayer » (panne seulement), vide « Rien à instruire » (+ « 2 dossiers expirent sous 30 jours › » quand c'est le cas).

## Delta à produire

- [x] Page refaite : onglets de file, table, panneau, pièces en vignettes, visionneuse (une et deux pièces), barre de décision collante (composant partagé avec TCK-3086 : `components/admin/super/briques/BarreDeDecision.tsx`, exporté par `briques/index.ts`), récapitulatif de « Vérifier », motif déplié et jetons, « Prévenir l'agence ».
- [x] Téléphone : liste → dossier → visionneuse plein écran → barre.
- [x] Références gelées de `console-f09-kyc` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — « Vérifier » : le récapitulatif nommant l'agence s'affiche **avant** tout appel ; un clic sur le verbe appelle `verify` **une** fois ; agence suspendue : la phrase dit « sa suspension reste en place ». Ablation : appeler `verify` au premier clic → rouge.
- [x] AC2 — « Rejeter » : le champ de motif n'existe pas dans le DOM avant le choix ; un jeton « Pièce illisible » préremplit le champ ; envoi refusé sous 5 caractères ; changer de dossier vide le motif.
- [x] AC3 — À 390 × 844 : depuis la liste, ouvrir un dossier, ouvrir une pièce en plein écran, revenir, « Vérifier », confirmer — **sans** défilement horizontal (`scrollWidth − innerWidth = 0` à chaque étape) ni `window.open` ; la barre « Rejeter / Vérifier » est visible sans défilement sur l'écran du dossier.
- [x] AC4 — Bureau : la visionneuse côte à côte affiche deux pièces (RCCM et pièce du dirigeant) dans le panneau ; aucune pièce ne s'ouvre dans un nouvel onglet.
- [x] AC5 — « Attend depuis 3 j » est en ocre (au-delà de 48 h), « attend depuis 5 h » ne l'est pas ; l'onglet « Expirent sous 30 j » envoie `filter[expiring_within]=30` et « Prévenir l'agence » appelle `remind` une fois, puis affiche « Agence prévenue ».
- [x] AC6 — Décision concurrente (409/422 de décision prise ailleurs) : bandeau d'information non rouge, file rafraîchie ; panne (500) : état gris avec « Réessayer » ; `support` **et** `viewer` par URL : « Réservé », ni tuiles à 0 ni « Réessayer », zéro appel à `admin/kyc` (serveur et navigateur). Ablation : retirer la garde → rouge.
- [x] AC8 — Non-régression (inventaire de l'audit) : statut et page dans l'URL ; compte « À instruire » identique à celui de l'accueil et de la colonne ; repli « Agence supprimée (#id) » ; « Seul un dossier soumis peut être instruit. » sur un dossier non soumis ; pièce manquante dite « Manquante » ; liens signés rafraîchis avant expiration.
- [x] AC7 — `/super-admin/kyc?dossier=<id>` ouvre ce dossier (panneau au bureau, écran au téléphone), même hors de la première page de la file.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) — **bureau et téléphone pour tous les écrans** (geste urgent) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3085.json` : les onze écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références **gelées par ce ticket**.
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents ; la barre de décision est une zone identique à celle de TCK-3086.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, table et panneau côte à côte (panneau à sa largeur de maquette) ; sous `xl`, le panneau passe en écran ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le contrat d'API (TCK-3080) ; le dossier en pleine page (approche B) et la revue en séquence (approche C).
- Une comparaison automatique des pièces ; la décision KYC dans la fiche d'agence (retirée).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Page serveur gardée (`garderPageDeConsole('/super-admin/kyc')`, `<title>` « KYC · Console Takussan ») → `components/admin/super/kyc/FileKyc.tsx` : onglets `?file=` (comptes : « À instruire » = `queueCountQueryOptions('kyc-pending')`, les autres `meta.counts`), `?page=`, `?dossier=<id>` (hors page : `GET admin/kyc/{id}`). Lectures : `lib/queries/file-kyc.ts`.
- `kyc-queue.tsx` refait : liste (« 3/3 pièces · attend depuis 3 j », ocre > 48 h), panneau (agence → fiche, avis d'identifiant partagé, échéance, rappels), barre de décision `briques/BarreDeDecision.tsx` (repos / confirmer / déplier, partagée avec TCK-3086) ; `verify`, `reject`, `remind` sous `<Geste>` (sentinelle `super_admin` : `admin/kyc/*` ne déclare aucun geste — le ticket disait `platform.kyc.view`, le code fait foi). Cliquet des écritures : 28 → 27.
- Pièces : `kyc/PiecesDuDossier.tsx` (vignettes, côte à côte RCCM + dirigeant au bureau, visionneuse plein écran « 1 / 3 ») ; `PdfViewer` gagne `enLigne` (aucun `target="_blank"`).
- Tests : `kyc/__tests__/page.test.tsx` (36, harnais `rendre`/`doublerLApi`) absorbe `KycEcheance.tck-601.test.tsx` (supprimé) et le cas « file du super-admin » de `LienPieceKyc.tck-1519`. Ablations rouges puis restaurées (md5) : `verify` au premier clic, garde serveur, `key` du motif, relais des pièces, `<Geste>` des verbes et de « Prévenir », épingle du dossier décidé ailleurs, repli sur le premier dossier.
- Mesures (Chrome à soi) : `scrollWidth − innerWidth = 0` à 390, 768, 1024, 1280 (liste, dossier, échéance) ; références `console-f09-kyc` a gelées (33 relevés) ; fiche `fidelite/TCK-3085.json` écrite mais pas encore jouée par `compare` (AC-F1 laissé ouvert). AC3 : au navigateur jusqu'au récapitulatif (390, sans débord) ; la confirmation et l'absence de `window.open` sont prouvées en jsdom.
- Écarts assumés : pas de nom du décideur ni du déposant (non servis), pas de « Prochaine échéance » au récapitulatif (calculée à la vérification), récapitulatif et motif dépliés dans la barre collante plutôt qu'en feuille du bas, vignette de PDF = icône. AC-F1 à F5 (comparaison au pixel) non mesurés. Le dossier décidé ailleurs est épinglé par la page (la file relue ne l'a plus) ; `?dossier=` ne retombe jamais sur un autre dossier (squelette, puis « introuvable »). Un PDF du côte à côte se recharge quand la file renouvelle ses liens signés (toutes les 7,5 min).

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôture, 09b, briques, coque gelée) : voir l'historique git.

Relevés frais de tous les écrans de la fiche, après la dernière modification de la page : outil `scripts/fidelite/fidelite.mjs`, `releve` en série (`--attente 2500`), puis `compare` contre les références gelées. La fiche `TCK-3085.json` étend `TCK-3036.json`. Appareils : téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9). Front `localhost:3001`, API `:8002`. Les états absents de la base de dev sont semés dans des lignes NEUVES, sous le verrou `semis`, puis annulés : différence des tables après annulation limitée à `jobs` et `scheduled_task_runs` (le planificateur), plus les lignes `activity_log` « consultation de données personnelles » que la lecture d'une fiche écrit (comportement du produit, non semé). Les états vides passent par `--fixtures` (lecture BFF réécrite), les chargements par un perturbateur qui retient la lecture puis `resetQueries`. Rapports : `takussan-web/.fidelite/CLO3/TCK-3085/` (non versionné).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| kyc a-0 · telephone | 29 | 11 | 0 · 3 | 6,02 | en-tête 0,01 · onglets 0,45 · barre du haut 0,01 |
| kyc a-0 · 1440 | 77 | 20 | 4 · 7 | 8,6 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-0 · 1280 | 77 | 20 | 4 · 7 | 8,31 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-1 · telephone | 4 | 9 | 11 · 10 | 15,04 | en-tête 0,01 · barre du haut 0,01 |
| kyc a-1 · 1440 | 77 | 20 | 4 · 7 | 8,6 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-1 · 1280 | 77 | 20 | 4 · 7 | 8,31 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-2 · telephone | 0 | 3 | 0 · 20 | 23,31 | barre du haut 5,44 |
| kyc a-2 · 1440 | 77 | 20 | 4 · 10 | 80,13 | rail 99,69 · colonne 99,75 · tête de page 99,02 |
| kyc a-2 · 1280 | 77 | 20 | 4 · 10 | 76,21 | rail 99,69 · colonne 99,75 · tête de page 99,02 |
| kyc a-3 · telephone | 4 | 13 | 12 · 7 | 77,33 | en-tête 96,46 · barre du haut 96,46 |
| kyc a-3 · 1440 | 78 | 19 | 4 · 8 | 8,98 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-3 · 1280 | 77 | 20 | 4 · 8 | 9,36 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-4 · telephone | 4 | 22 | 13 · 7 | 59,68 | en-tête 96,46 · barre du haut 96,46 |
| kyc a-4 · 1440 | 80 | 26 | 4 · 8 | 8,66 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-4 · 1280 | 80 | 26 | 4 · 8 | 8,1 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-5 · telephone | 29 | 10 | 0 · 3 | 3,51 | en-tête 0,01 · onglets 0,45 · barre du haut 0,01 |
| kyc a-5 · 1440 | 74 | 21 | 1 · 27 | 10,63 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-5 · 1280 | 74 | 21 | 1 · 27 | 9,87 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-6 · telephone | 0 | 8 | 21 · 11 | 9,77 | en-tête 7,11 · onglets 8,19 · barre du haut 7,11 |
| kyc a-6 · 1440 | 77 | 15 | 6 · 9 | 9,64 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-6 · 1280 | 77 | 15 | 6 · 9 | 9,3 | rail 0,09 · colonne 0,04 · tête de page 0 |
| kyc a-7 · telephone | 28 | 12 | 1 · 3 | 3,99 | en-tête 0,01 · onglets 1,16 · barre du haut 0,01 |
| kyc a-7 · 1440 | 70 | 14 | 1 · 4 | 0,67 | rail 0,09 · colonne 0,14 · tête de page 0 |
| kyc a-7 · 1280 | 70 | 14 | 1 · 4 | 0,72 | rail 0,09 · colonne 0,14 · tête de page 0 |
| kyc a-8 · telephone | 28 | 8 | 1 · 6 | 10,35 | en-tête 0,01 · onglets 1,16 · barre du haut 0,01 |
| kyc a-8 · 1440 | 66 | 14 | 1 · 4 | 4,2 | rail 0,09 · colonne 0,14 · tête de page 0 |
| kyc a-8 · 1280 | 66 | 14 | 1 · 4 | 4,14 | rail 0,09 · colonne 0,14 · tête de page 0 |
| kyc a-9 · telephone | 27 | 9 | 0 · 5 | 3,18 | en-tête 0,01 · onglets 0 · barre du haut 0,01 |
| kyc a-9 · 1440 | 49 | 9 | 0 · 6 | 1,33 | rail 0,17 · colonne 0 · tête de page 0 |
| kyc a-9 · 1280 | 49 | 9 | 0 · 6 | 1,49 | rail 0,17 · colonne 0 · tête de page 0 |
| kyc a-10 · telephone | 22 | 9 | 0 · 6 | 3,18 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| kyc a-10 · 1440 | 37 | 9 | 0 · 6 | 1,32 | rail 0,09 · colonne 0 · tête de page 0 |
| kyc a-10 · 1280 | 37 | 9 | 0 · 6 | 1,48 | rail 0,09 · colonne 0 · tête de page 0 |

États : semés (Keur Immo Mbour soumise il y a 5 j avec trois pièces image et le NINEA de Teranga Logis, soumise il y a 5 h ; Ndar Immo vérifiée). a-2 à a-4 ouverts par perturbateur (vignette, « Vérifier… », « Rejeter… ») ; a-6 (« Décidé ailleurs ») sur `?dossier=<id>` : le perturbateur clique « Vérifier… » puis « Vérifier » et la page reçoit 422 `kyc.not_transitionable` sur le dossier relu vérifié (rien n'est écrit) ; a-7 par `--fixtures` (file vide) ; a-8 (chargement) par un perturbateur qui retient `/api/super-admin/kyc*` et réinitialise les requêtes de la file. a-5 (« Expirent sous 30 j ») est relevé au téléphone comme la liste.

**Défauts corrigés** (`kyc/FileKyc.tsx`) : au téléphone, la liste sans `?dossier=` déclarait à la coque l'en-tête « ← Keur Immo Mbour » du panneau monté pour le bureau, et cachait la barre d'onglets. Le retour (et l'en-tête de détail) n'existe plus que sur l'écran du dossier. Zones de a-0, a-5 : en-tête 7,11 → 0,01 %, barre d'onglets 8,19 → 0,45 %, page 9,14 → 6,02 % (a-0).

**Écarts acceptés propres à la page** :
- **1 · Donnée** : noms, délais, nombre de dossiers par file ; déposant et ancienneté non servis ; pièces semées dessinées par l'application, pas par la maquette ; pastille du KYC dans la barre d'onglets (a-7, a-8 : 1,16 %, le compte des dossiers en attente n'est pas réécrit par la fixture).
- **2 · Brique** : visionneuse plein écran (a-2 : rail, colonne et tête de page à 99 % sous le voile au bureau ; barre du haut 5,44 % au téléphone).
- **4 · Choix assumé** (`## Livraison`, « Écarts assumés ») : récapitulatif et motif dépliés dans la barre collante plutôt qu'en feuille du bas (a-3, a-4 au téléphone : en-tête et barre du haut à 96 % sous le voile de la feuille dessinée) ; le dossier décidé ailleurs est épinglé par la page (a-6 au téléphone : le produit reste sur l'écran du dossier, la maquette revient à la liste ; en-tête 7,11 %, onglets 8,19 %) ; pas de « Prochaine échéance » au récapitulatif ; vignette de PDF = icône. — **résolu, lot fidélité 5** : au téléphone, « Vérifier… » et « Rejeter… » ouvrent la feuille du bas de la maquette (`FeuilleDuBas`, pied Annuler + verbe tactiles, titre « Rejeter le KYC »), la barre reste au repos derrière ; bureau inchangé. a-3 téléphone 77,33 → 18,38 %, a-4 59,68 → 15,13 % ; le reste est la donnée du dossier relevé (Dakar Immo #1 : ni NINEA partagé ni conditions, pièce dirigeant expirée — catégorie 1).
- **5 · Appariement** : libellés de la pièce du dirigeant rapprochés du texte « Carte d'identité » de la vignette dessinée.

**AC-F3** : déposant (« par Mamadou Thiaw, gérant ») et « Prochaine échéance » (`## Livraison`) ; « Raison sociale » et la table d'identité de la feuille du téléphone (feuille non rendue, choix assumé) ; éléments du produit sous la visionneuse ou la feuille (`AM`, l'outil ne voit pas l'occultation).

**AC-F4** : zones ≤ 0,5 % sur tous les relevés, sauf ceux qui portent un voile ou un autre écran, chacun classé ci-dessus : a-2 (visionneuse, catégorie 2), a-3 et a-4 au téléphone (feuille contre barre, catégorie 4), a-6 au téléphone (dossier épinglé, catégorie 4), a-7 et a-8 au téléphone (pastille de compte, catégorie 1). La fiche ne peut pas exclure une zone pour un seul écran (les zones se filtrent par appareil) : l'exception est écrite ici.

AC-F1 n'est pas l'objet de cette clôture et reste tel quel.

**Écarts acceptés communs à la famille** (ADR-0142, « La coque gelée (2026-12-04) », cités et non rouverts) :
- **2 · Brique partagée** : `ui/Dialog` (voile, position — position résolue, lot fidélité 5 —, largeur ; rail, colonne et tête de page à 75-99 % sous le voile de tout dialogue, feuille ou visionneuse) ; filet transparent de `Button` (`bordure 0 → 1` ; résolu, lot fidélité 5) ; pastille d'état 22/12 ; `X` de fermeture 14,4 contre 18 px ; trait 2 contre 1,9 des icônes lucide ; `EmptyState` et `EtatDeLecture` (icône, largeur de la description ; `EmptyState` résolu, lot fidélité 5).
- **3 · Encre opaque** (TCK-658) : entrées de la colonne et icônes de la barre du téléphone `rgba(31,24,17,0.8)` → `rgb(76,70,65)`, et tout texte atténué de la maquette rendu en `text-encre-douce` / `text-muted-foreground`.
- **5 · Appariement de l'outil** : cellule `td` de 40 px de la maquette appariée à la pastille du produit (`hauteur 40 → 22`, `fond`, `rayon`, `marges`) ; libellés appariés à un homonyme d'une autre région (en-tête de colonne et libellé de dialogue, puce et ligne) ; écrans du téléphone sans `ligne …` déclarée côté maquette (`AM ligne …`).

**AC-F3 — absents, motif commun** : « Aller au contenu principal » (lien d'évitement `sr-only` du produit, absent des maquettes) et « Service dégradé » (pastille de la colonne quand le courrier de dev est en repli, état de l'environnement) sont absents de la maquette sur tous les écrans. Le fil « … » de la maquette contre « Retour aux … » du produit est l'en-tête de détail de la coque (ADR-0142, coque gelée). Tout autre absent est nommé ci-dessous avec sa catégorie.

#### AC-F1 — fiche complétée (clôture finale, 2026-12-04)

Re-comparaison des relevés de la clôture ci-dessus (inchangés : aucune page de ce ticket n'a changé depuis) contre la fiche complétée ; rapports et rideaux `takussan-web/.fidelite/F1F5/apres/TCK-3085/<écran>-<appareil>/rideau.html` (non versionné), l'avant dans `takussan-web/.fidelite/F1F5/avant/TCK-3085/`. Aucun écran manquant : la fiche couvre les 11 écrans de l'approche a du catalogue, × téléphone, 1440 et 1280, références gelées par ce ticket.

**Complété** :
- `persona` : `super-admin` → `console-super-admin` (persona des relevés de la clôture ; `super-admin` n'existe pas dans `personas.json`). La maquette dessine chaque écran au même niveau sur les deux appareils : aucun `persona_par_appareil`.
- **Rôles** : la fiche n'en avait aucun ; ses quatre rôles vivaient sous `roles_css`, une clé que l'outil ne lit pas, en sélecteurs CSS qu'il ne résout pas. Remplacés par : ligne de la file (la première, tous appareils), panneau du dossier, barre de décision (bureau), barre de décision du téléphone. La visionneuse n'a pas de rôle : côté produit c'est une image dans le portail de `ui/Dialog`, sans texte relevable — elle reste jugée au pixel (a-2, catégorie 2 déjà écrite).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels |
|---|---|---|---|---|
| a-0 · téléphone | 32 | 14 | 0 · 4 | 6,02 |
| a-0 · 1440 | 81 | 26 | 4 · 7 | 8,6 |
| a-0 · 1280 | 81 | 26 | 4 · 7 | 8,31 |
| a-1 · téléphone | 4 | 12 | 11 · 11 | 15,04 |
| a-1 · 1440 | 81 | 26 | 4 · 7 | 8,6 |
| a-1 · 1280 | 81 | 26 | 4 · 7 | 8,31 |
| a-2 · téléphone | 0 | 3 | 0 · 22 | 23,31 |
| a-2 · 1440 | 81 | 26 | 4 · 10 | 80,13 |
| a-2 · 1280 | 81 | 26 | 4 · 10 | 76,21 |
| a-3 · téléphone | 4 | 13 | 13 · 8 | 77,33 |
| a-3 · 1440 | 81 | 22 | 4 · 9 | 8,98 |
| a-3 · 1280 | 80 | 23 | 4 · 9 | 9,36 |
| a-4 · téléphone | 4 | 25 | 13 · 8 | 59,68 |
| a-4 · 1440 | 83 | 29 | 4 · 9 | 8,66 |
| a-4 · 1280 | 83 | 29 | 4 · 9 | 8,1 |
| a-5 · téléphone | 29 | 10 | 0 · 5 | 3,51 |
| a-5 · 1440 | 74 | 21 | 1 · 30 | 10,63 |
| a-5 · 1280 | 74 | 21 | 1 · 30 | 9,87 |
| a-6 · téléphone | 0 | 8 | 22 · 12 | 9,77 |
| a-6 · 1440 | 79 | 20 | 6 · 10 | 9,64 |
| a-6 · 1280 | 79 | 20 | 6 · 10 | 9,3 |
| a-7 · téléphone | 28 | 12 | 1 · 5 | 3,99 |
| a-7 · 1440 | 70 | 14 | 1 · 7 | 0,67 |
| a-7 · 1280 | 70 | 14 | 1 · 7 | 0,72 |
| a-8 · téléphone | 28 | 8 | 1 · 8 | 10,35 |
| a-8 · 1440 | 66 | 14 | 1 · 7 | 4,2 |
| a-8 · 1280 | 66 | 14 | 1 · 7 | 4,14 |
| a-9 · téléphone | 27 | 9 | 0 · 7 | 3,18 |
| a-9 · 1440 | 49 | 9 | 0 · 9 | 1,33 |
| a-9 · 1280 | 49 | 9 | 0 · 9 | 1,49 |
| a-10 · téléphone | 22 | 9 | 0 · 8 | 3,18 |
| a-10 · 1440 | 37 | 9 | 0 · 9 | 1,32 |
| a-10 · 1280 | 37 | 9 | 0 · 9 | 1,48 |

Zones inchangées (tableau de la clôture). **Lignes neuves, classées** : panneau 895 → 809 px (contenu du dossier semé, 1) et filet en `ring` plutôt qu'en bordure (même rendu, 5) ; barre de décision +2 px, sans `gap` (structure, 5) ; titre de ligne 14 → 12,6 px et « Dossier complet » 13 → 12,6 (densité ×0,9 du bureau, ADR-0107, 4) ; barre du téléphone en carte avec le récapitulatif (4, « Écarts assumés ») ; « Vérifier » apparié au libellé d'une autre rangée (5) ; « Plus ancien d'abord » apparié à la ligne quand la première ligne manque (a-6, 5) ; rôle introuvable des deux côtés (pages réservées, file vide, chargement, panneau fermé de a-5 : 5, outil) ; ligne de la file absente au téléphone de a-6 (le dossier épinglé reste ouvert, 4, déjà écrit).

**Signalé, non corrigé (page hors de ce lot)** : au bureau, la ligne de la file porte l'avis « ⚠ NINEA déjà porté par … » (`kyc-queue.tsx` l. 208-212, à toute largeur), que la maquette ne dessine qu'au téléphone (`LigneDossierTel` ; au bureau `ListeFile` fixe la ligne à 64 px et l'avis vit dans le panneau). D'où la ligne à 75,6 px au lieu de 64 et les rangées suivantes décalées (chevrons +2,7 / +5,8 px, déjà dans le tableau de la clôture). Ni catégorie 1 à 5, ni choix écrit : à trancher — l'avis réservé au téléphone (`max-xl:`), ou le choix écrit dans la `## Livraison`. AC-F2 n'est pas l'objet de ce bloc et reste tel quel.

**Décision (clôture, 2026-12-04)** — la ligne « ⚠ NINEA déjà porté… » de la file est réservée au téléphone (`xl:hidden`, `kyc-queue.tsx`) : la maquette ne la dessine qu'au téléphone, et au bureau le dossier ouvert à côté porte l'avis des identifiants partagés (`IdentifiantsPartages`). La ligne de la file revient à 64 px.
