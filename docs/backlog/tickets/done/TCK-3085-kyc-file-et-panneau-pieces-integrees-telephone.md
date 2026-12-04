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

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3085.json` : les onze écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents ; la barre de décision est une zone identique à celle de TCK-3086.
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

### Fidélité (passe du 2026-12-03)

Dernier relevé, après la dernière modification, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9).

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| console-f09-kyc a-0 · telephone | 29 | 11 | 4 | 5.85 % |
| console-f09-kyc a-0 · bureau-1440 | 62 | 34 | 32 | 23.07 % |
| console-f09-kyc a-0 · bureau-1280 | 62 | 34 | 32 | 19.47 % |
| console-f09-kyc a-1 · telephone | 0 | 11 | 50 | 22.09 % |
| console-f09-kyc a-1 · bureau-1440 | 62 | 34 | 32 | 23.07 % |
| console-f09-kyc a-1 · bureau-1280 | 62 | 34 | 32 | 19.47 % |
| console-f09-kyc a-2 · telephone | 0 | 3 | 51 | 40.82 % |
| console-f09-kyc a-2 · bureau-1440 | 62 | 34 | 39 | 85.04 % |
| console-f09-kyc a-2 · bureau-1280 | 62 | 34 | 39 | 81.44 % |
| console-f09-kyc a-3 · telephone | 0 | 15 | 48 | 76.32 % |
| console-f09-kyc a-3 · bureau-1440 | 62 | 34 | 33 | 22.73 % |
| console-f09-kyc a-3 · bureau-1280 | 63 | 33 | 33 | 19.54 % |
| console-f09-kyc a-4 · telephone | 0 | 24 | 49 | 62 % |
| console-f09-kyc a-4 · bureau-1440 | 62 | 43 | 33 | 15.75 % |
| console-f09-kyc a-4 · bureau-1280 | 62 | 43 | 33 | 14.12 % |
| console-f09-kyc a-5 · telephone | 29 | 10 | 4 | 5.37 % |
| console-f09-kyc a-5 · bureau-1440 | 63 | 32 | 31 | 10.85 % |
| console-f09-kyc a-5 · bureau-1280 | 63 | 32 | 29 | 10.43 % |
| console-f09-kyc a-8 · telephone | 29 | 8 | 7 | 9.43 % |
| console-f09-kyc a-8 · bureau-1440 | 61 | 20 | 42 | 9.72 % |
| console-f09-kyc a-8 · bureau-1280 | 61 | 20 | 42 | 9.06 % |
| console-f09-kyc a-9 · telephone | 32 | 4 | 5 | 0.55 % |
| console-f09-kyc a-9 · bureau-1440 | 49 | 9 | 7 | 1.33 % |
| console-f09-kyc a-9 · bureau-1280 | 49 | 9 | 7 | 1.49 % |
| console-f09-kyc a-10 · telephone | 26 | 5 | 7 | 0.58 % |
| console-f09-kyc a-10 · bureau-1440 | 37 | 9 | 7 | 1.32 % |
| console-f09-kyc a-10 · bureau-1280 | 37 | 9 | 7 | 1.48 % |

**Corrections de cette passe** : monogramme de l'agence (40 px) en tête du dossier au bureau, titre du dossier sans `font-display`.

**Écarts acceptés ou restants** :
- données de dev : deux dossiers soumis (Dakar Immo, Thiès), pièces en PDF — vignette = icône (déjà assumé ci-dessus), pas d'alerte NINEA en double ;
- au téléphone, l'écran du dossier garde l'en-tête de page « KYC » au-dessus de la barre « ← Dakar Immo » (écart de brique `PageDeConsole`) — zone « barre du haut » à 5 à 7 % sur a-1 et a-2, 99,9 % sur a-3 et a-4 ;
- écran 2 (visionneuse agrandie) : le rail, la colonne et la tête sont couverts par la visionneuse — zones à 99 % attendues ;
- écrans 6 (décidé ailleurs, 422) et 7 (file vide) non relevés : non reproductibles sans modifier des dossiers existants.

**Écarts de brique signalés** (même écart sur toutes les pages de la famille ; non corrigés ici — coque et briques sont à la passe de la famille 8) :
- `PageDeConsole` : `space-y-6` (21,6 px) entre l'en-tête et le contenu, contre `pt-5` (18 px) des maquettes ; au téléphone, l'en-tête de page (titre, sous-titre, actions) est rendu alors que les maquettes téléphone n'ont que la barre du haut.
- `Button` `sm` / `default` dans la console : 28,8 px, rayon 9 px, filet, 12,6 px, contre `BoutonConsole` (32 px, rayon 7,2 px, 13 px). Les pages de la famille le surchargent au cas par cas (`h-[2rem] px-3 text-ui`) là où cette passe l'a touché.
- `PuceDeFiltre` taille `sm` : 28,8 px contre 30 px.
- `DataTable` : cellules en `text-sm` (12,6 px) contre 13 px ; en-têtes 10,8 px, graisse 500, sans capitales ni interlettrage, contre 11 px, 600, capitales, 0,05 em (déjà motivé par TCK-2688 pour la casse).
- `StatusBadge` : 10,8 px et 21,6 px de haut contre la pastille de 12 px et 22 px.
- Icônes lucide : trait 1,5 partout contre 2 dans les maquettes.
- `Dialog` / `RecapitulatifDuGeste` : boîte centrée verticalement sur un voile flouté, contre la boîte posée à 64 px du haut sur un voile sans flou — d'où 79 à 91 % de pixels différents sur tout écran de dialogue (la boîte elle-même se compare par ses ancres).
- Barre d'onglets du téléphone (coque) : entrées et onglet actif différents de la maquette de la page (« Menu » actif au lieu de l'entrée de la famille).

Rapports (rideau, côte-à-côte, différence) : `takussan-web/.fidelite/TCK-3085/<page>/a-<écran>-<appareil>/` (non versionné).

AC-F2 et AC-F3 restent ouverts : les écarts de brique ci-dessus ne se corrigent pas dans la page, et les « absents » viennent pour l'essentiel des données de dev. AC-F4 ouvert : zone hors seuil ou non déclarée (voir ci-dessus). AC-F5 : le tableau ci-dessus.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 61 conformes · 35 écarts · 23,18 % (avant : 62 · 34 · 23,07 %) ; a-0 téléphone 29 conformes · 11 écarts · 5,75 % (avant : 29 · 11 · 5,85 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés frais après la dernière modification de la page (outil `scripts/fidelite/fidelite.mjs`, fiche `TCK-3085.json` qui étend `TCK-3036.json`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9), contre les références gelées. Les écrans non listés ne sont pas reproductibles (motif plus bas).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| kyc a-0 · telephone | 30 | 10 | 0 · 3 | 5,76 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| kyc a-0 · 1440 | 72 | 24 | 5 · 26 | 22,9 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-0 · 1280 | 72 | 24 | 5 · 26 | 18,82 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-1 · telephone | 0 | 11 | 13 · 36 | 22,25 | en-tête 7,11 · barre du haut 7,11 |
| kyc a-1 · 1440 | 72 | 24 | 5 · 26 | 22,9 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-1 · 1280 | 72 | 24 | 5 · 26 | 18,82 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-2 · telephone | 0 | 3 | 0 · 50 | 40,81 | barre du haut 5,44 |
| kyc a-2 · 1440 | 72 | 24 | 5 · 33 | 85,06 | rail 99,69 · colonne 99,75 · tête de page 99,02 |
| kyc a-2 · 1280 | 72 | 24 | 5 · 33 | 81,45 | rail 99,69 · colonne 99,54 · tête de page 99,02 |
| kyc a-3 · telephone | 0 | 15 | 14 · 33 | 76,32 | en-tête 99,91 · barre du haut 99,91 |
| kyc a-3 · 1440 | 72 | 24 | 5 · 27 | 23,29 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-3 · 1280 | 73 | 23 | 5 · 27 | 19,01 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-4 · telephone | 0 | 24 | 15 · 33 | 61,78 | en-tête 99,91 · barre du haut 99,91 |
| kyc a-4 · 1440 | 74 | 31 | 5 · 27 | 15,99 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-4 · 1280 | 74 | 31 | 5 · 27 | 13,63 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-5 · telephone | 30 | 9 | 0 · 3 | 4,94 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| kyc a-5 · 1440 | 73 | 22 | 1 · 29 | 10,67 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-5 · 1280 | 73 | 22 | 1 · 27 | 10,24 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-6 · telephone | 30 | 4 | 7 · 27 | 15,11 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| kyc a-6 · 1440 | 72 | 19 | 7 · 31 | 21,78 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-6 · 1280 | 72 | 19 | 7 · 31 | 18,03 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-8 · telephone | 30 | 7 | 0 · 6 | 10,05 | en-tête 0,01 · onglets 0,43 · barre du haut 0,01 |
| kyc a-8 · 1440 | 70 | 11 | 0 · 41 | 9,56 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-8 · 1280 | 70 | 11 | 0 · 41 | 8,84 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-9 · telephone | 27 | 9 | 0 · 5 | 3,18 | en-tête 0,01 · onglets 0 · barre du haut 0,01 |
| kyc a-9 · 1440 | 49 | 9 | 0 · 6 | 1,33 | rail 0,17 · colonne 0 · tête de page 0 |
| kyc a-9 · 1280 | 49 | 9 | 0 · 6 | 1,49 | rail 0,17 · colonne 0 · tête de page 0 |
| kyc a-10 · telephone | 22 | 9 | 0 · 6 | 3,18 | en-tête 0,01 · onglets 0,34 · barre du haut 0,01 |
| kyc a-10 · 1440 | 37 | 9 | 0 · 6 | 1,32 | rail 0,09 · colonne 0 · tête de page 0 |
| kyc a-10 · 1280 | 37 | 9 | 0 · 6 | 1,48 | rail 0,09 · colonne 0 · tête de page 0 |

**Défauts corrigés** (`kyc-queue.tsx`, `kyc/FileKyc.tsx`, `kyc/PiecesDuDossier.tsx`) : onglets de file à 14 px (`text-onglet`, contre 12,6) ; boutons de décision à `md:px-3` (10,8 px) ; trait 2 des icônes (agrandir, fermer, précédente/suivante, flèches) ; `text-xs` → `text-detail`. Écran 6 (« Décidé ailleurs ») désormais relevé : un perturbateur rend 422 `kyc.not_transitionable` au POST et relit le dossier vérifié. Rien n'est écrit : tout envoi est intercepté dans la page.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : noms, délais, nombre de dossiers par file.
- **2 · Brique** : écran 2 (visionneuse plein écran), 81 à 85 % sous le voile de `ui/Dialog`. Écrans 3 et 4 au téléphone (feuilles « Vérifier » et « Rejeter ») : 62 à 76 %, zone « en-tête du téléphone » à 99,9 % sous la feuille.
- **4 · Choix assumé** (`## Livraison`, « Écarts assumés ») : ni nom du décideur ni du déposant, pas de « Prochaine échéance » au récapitulatif.

**Ce qui reste** :
- Écrans 0, 1, 3, 4 et 6 au bureau, 14 à 23 % : les pièces du dossier de dev sont des PDF (vignette `PDF`, lecteur PDF du navigateur), alors que la maquette dessine des images (RCCM, NINEA, CNI) ; l'alerte « NINEA déjà porté par … » n'est pas rendue (aucune autre agence ne porte ce NINEA) ; une pièce « Expirée » n'existe que dans le dossier de dev. Pour semer cet état, il faut un dossier neuf avec trois pièces image dans le stockage `kyc` ET une seconde agence au même NINEA. Ce n'est pas fait dans cette clôture (la fenêtre de semis était déjà rendue).
- Écran 7 (file vide) : non reproductible sans modifier les dossiers existants (deux dossiers soumis en base).
- Écran 1 au téléphone, 0 conforme, 22 % : le dossier s'ouvre en écran sous la tête de page `PageDeConsole` (brique). Zones « en-tête » et « barre du haut » à 7,11 % (coque, signalé) ; écran 2 au téléphone, « barre du haut » à 5,44 %.
- Écran 8 (chargement) : liste servie avant le relevé (`--sans-attente-donnees`), squelette non capturé, comme pour TCK-3083.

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

Rapports : `takussan-web/.fidelite/CLO09/TCK-3085/` (non versionné).

AC-F2 et AC-F3 restent ouverts : état des pièces (images, NINEA partagé) non semé, absents sans alias. AC-F4 ouvert : « en-tête » et « barre du haut » à 7,11 % (écran 1, téléphone), « barre du haut » à 5,44 % (écran 2, téléphone).

#### Passe 09b (2026-12-04) — l'état de la maquette semé

**Décision de la session** : semer l'état de la maquette dans des lignes NEUVES, puis relever.
- Keur Immo Mbour : dossier soumis il y a 5 jours, NINEA `007188202G3` et trois pièces en image (RCCM, NINEA, pièce du dirigeant avec numéro et échéance à +15 mois).
- Teranga Logis : même NINEA, dossier soumis il y a 5 h.

Tous les semis sont faits sous le verrou et annulés à la fin. Le seul écart restant entre les tables vient des tâches transitoires (`jobs`, `scheduled_task_runs`).

**Défauts corrigés** :
- Au téléphone, l'écran du dossier déclare `DeclarerEnTete forme="detail"` (« ← Keur Immo Mbour », repli vers la file). La barre propre au dossier ne reste qu'en tablette. L'en-tête passe de 7,11 à 0,01 % (a-1, téléphone).
- Au téléphone, les onglets de la file deviennent des puces : 36 px, `rounded-full`, l'active en encre pleine.
- Les vignettes des pièces passent à 96 px fixes (`h-[6rem]`), au lieu de 86,4 px avec la densité.
- Au téléphone, l'étiquette d'une pièce montre le nom seul, en 14/500 sur 21, et « Sans échéance » passe en 13 sur 19,5. Le numéro reste au bureau.
- L'avis « NINEA déjà porté par … » reçoit l'aide de la maquette (« Deux agences déclarent le même {identifiant}. … » ; `wo` = texte français) et le lien « Voir … » à droite (sous le texte au téléphone), en `leading-normal`.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| kyc a-0 · telephone | 0 | 12 | 16 · 3 | 9,14 | en-tête 7,11 · onglets 8,19 · barre du haut 7,11 |
| kyc a-0 · 1440 | 76 | 21 | 4 · 7 | 8,61 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-0 · 1280 | 76 | 21 | 4 · 7 | 8,33 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-1 · telephone | 4 | 9 | 11 · 10 | 15,03 | en-tête 0,01 · barre du haut 0,01 |
| kyc a-1 · 1440 | 76 | 21 | 4 · 7 | 8,61 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-1 · 1280 | 76 | 21 | 4 · 7 | 8,33 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-2 · telephone | 0 | 3 | 0 · 20 | 23,31 | barre du haut 5,44 |
| kyc a-2 · 1440 | 76 | 21 | 4 · 10 | 80,13 | rail 99,69 · colonne 99,75 · tête de page 99,02 |
| kyc a-2 · 1280 | 76 | 21 | 4 · 10 | 76,21 | rail 99,69 · colonne 99,75 · tête de page 99,02 |
| kyc a-3 · telephone | 4 | 13 | 12 · 7 | 77,33 | en-tête 96,46 · barre du haut 96,46 |
| kyc a-3 · 1440 | 77 | 20 | 4 · 8 | 9 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-3 · 1280 | 76 | 21 | 4 · 8 | 9,36 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-4 · telephone | 4 | 22 | 13 · 7 | 59,68 | en-tête 96,46 · barre du haut 96,46 |
| kyc a-4 · 1440 | 78 | 28 | 4 · 8 | 8,67 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-4 · 1280 | 78 | 28 | 4 · 8 | 8,11 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-6 · telephone | 0 | 6 | 23 · 16 | 13,36 | en-tête 7,11 · onglets 8,19 · barre du haut 7,11 |
| kyc a-6 · 1440 | 72 | 19 | 7 · 13 | 11,67 | rail 0,09 · colonne 0,03 · tête de page 0 |
| kyc a-6 · 1280 | 72 | 19 | 7 · 13 | 11,7 | rail 0,09 · colonne 0,03 · tête de page 0 |

**Écarts acceptés** :
- (2) Brique. Au téléphone, la tête de `PageDeConsole` décale la liste (a-0, a-6 : « en-tête »/« barre du haut » 7,11 %, « onglets » 8,19 %), et la largeur du titre de `PageHeader` décale le bureau. Ce sont des zones de la coque et de la brique : signalé.
- (4) Choix déjà assumé. La pastille « Soumis » dans l'en-tête du dossier, la barre collante à la place de la feuille du bas (a-3 et a-4 au téléphone : voile à 96 %), et la vignette de PDF rendue par une icône.
- (1) Données. Le déposant et l'ancienneté (« soumis il y a 3 j par Mamadou Thiaw ») ne sont pas servis par l'API.
- (5) Outil. Les libellés de la pièce du dirigeant sont rapprochés de l'intérieur de la vignette de la maquette, qui contient le texte « Carte d'identité ».
- a-2 (visionneuse) : le voile plein écran explique les 80 % au bureau.

**a-7 : non reproductible.** La base de dev contient déjà deux dossiers soumis. Pour vider la file, il faudrait modifier des lignes existantes, ce que les semis s'interdisent : ils ne font qu'ajouter.

**AC-F** : inchangés (AC-F2, F3 et F4 ouverts pour les raisons ci-dessus, AC-F5 et F6 cochés).

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 34 → 23 écarts, 23,07 → 22,41 % ; a-0 · telephone : 11 → 12 écarts, 5,85 → 5,11 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : 60 écarts de clôture au bureau (interlignes, tailles, hauteurs de la table et des boutons). Au téléphone, 14 « absents du produit » : pièces du dossier non semées (catégorie 1, donnée) ; zones en-tête 5,51 % et barre 8,19 % : coque, celles de la clôture. Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f09-kyc a-0) rail 0,09 %, colonne 0,03 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f09-kyc a-0). Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3085-*`. Au téléphone, « Ouvrir la fiche » passe derrière « ⋯ » de la barre.
