---
id: TCK-3085
title: "KYC, le geste urgent : la file et la décision côte à côte avec les pièces dans le panneau (vignettes, visionneuse de deux pièces), « attend depuis », file « Expirent sous 30 j » et « Prévenir l'agence », « Vérifier » qui dit sa conséquence, et au téléphone liste → dossier → barre de décision (décisions 1a et 3b)"
status: todo
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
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
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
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

