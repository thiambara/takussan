---
id: TCK-3086
title: "Passages en agence : une file « À décider » qui dit avant d'ouvrir si l'on peut décider (demandeur nommé, KYC en colonne, attente), une demande en page avec les statuts à largeur utile et une colonne de décision collante qui dit la conséquence (abonnement Pro, prix) ; « Relancer pour le KYC » (décision 3b)"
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
    - "docs/models-spec.md#49-agencyupgraderequest-"
tags: [front, console, super-admin, comptes, passages, kyc, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Une personne qui demande à devenir agence n'attend plus 21 jours sans issue : le `super_admin` sait **depuis la liste** si la demande est décidable (KYC vérifié ou non), relance la demandeuse d'un geste quand le KYC manque, et approuve en sachant ce que l'approbation déclenche — l'abonnement Pro, son prix, dès aujourd'hui ([audit 09](../../../qa/audit-ux-2026-11/09-console-comptes-et-agences.md#3-passages-en-agence--super-adminagency-upgrade-requests-et-id), chantier **F** et la part passages du chantier **A** ; décision **3b** : les passages s'ouvrent en page, avec la barre de décision partagée avec la file KYC).

## Contrat de données

Lit, de **TCK-3080** § 6 : `GET admin/agency-upgrade-requests` (`submitter`, `agency`, `kyc_state`, `waiting_days`, `meta.counts`, `filter[status]`, `filter[kyc_state]`), `GET …/{id}` (`offer`, `submitter.phone`/`email`, `last_kyc_reminder_at`, pièces, identifiants partagés). Écrit : `POST …/{id}/approve` (commentaire facultatif), `…/reject` (motif ≥ 5), `…/remind-kyc`. Le compte de la colonne (`pending-count`) est invalidé après chaque décision.

Relevé du 2026-12-03 (à re-mesurer) : `app/(super-admin)/super-admin/agency-upgrade-requests/page.tsx` (335), `…/[id]/page.tsx` (396), `components/super-admin/ReviewActionsModal.tsx`, `components/kyc/SharedIdentifiersNotice.tsx`, `components/files/PdfViewer.tsx`.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f09-passages&a=a` — écrans « File « À décider » », « Demande au KYC vérifié », « Demande au KYC à compléter », « Dialogue « Rejeter » », « Aucun passage à décider », « Niveau Support : réservé », « Niveau Lecture : réservé », bureau et téléphone — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre **« Passages en agence »**, sous-titre « Les personnes qui demandent à devenir une agence. On décide quand le KYC est vérifié ; l'approbation ouvre l'abonnement. » ; onglets **« À décider · n »** (défaut, `filter[status]=pending`) · « Décidées · n ».
- **File** : table Demandeur (nom, ville) · Raison sociale · **KYC** (« Vérifié » / « Soumis il y a 2 j » / « À compléter ») · Agents prévus · **Attend depuis** (ocre au-delà de 7 jours) · action **« Examiner »** (KYC vérifié) ou **« Relancer pour le KYC »** (KYC manquant) ou « Voir le KYC soumis » (vers `/kyc?dossier=<id>`) ; plus ancienne d'abord. Vide : « Aucun passage à décider » + « La dernière demande a été approuvée par Mariama Diallo le 12 nov. (Casamance Logis). ».
- **Demande, en page**, deux colonnes : à gauche **« Demande de Fatou Sow — Keur Fatou Immobilier SARL »**, demandeuse (nom, téléphone, e-mail, « Ouvrir sa fiche »), « Identité de la société » (raison sociale, adresse fiscale, **RCCM**, NINEA et RIB masqués avec « afficher »), avis d'identifiants partagés, « Statuts de la société · n pièces » en visionneuse **à largeur utile** ; à droite la **colonne de décision collante** (`BarreDeDecision` de TCK-3085, ou créée ici si ce ticket passe le premier) : conditions (KYC ✓/✗ avec « KYC vérifié le 21 nov. par Cheikh Ba », identifiants partagés, statuts fournis), **« L'approbation ouvre l'abonnement Pro »** — « 25 000 F CFA par mois · dès aujourd'hui · Fatou Sow devient admin de Keur Fatou Immobilier et peut inviter ses 4 agents. » (lu dans `offer`) —, « Approuver » / « Rejeter ».
- **KYC à compléter** : « Approuver » désactivé **avec sa raison** (« On ne peut pas approuver tant que le KYC n'est pas vérifié. Relancez la demandeuse : elle recevra ce message. »), l'aperçu du message et « Relancer pour le KYC » ; « Dernière relance : aucune · demande reçue il y a 21 j. ».
- **Rejeter** : « Rejeter la demande de Fatou Sow ? », motifs fréquents en jetons (« Statuts non signés »…), « La demandeuse recevra ce motif et pourra déposer une nouvelle demande. Son compte de bailleresse reste tel quel. ».
- **Téléphone** (lisible) : la demande en une colonne, la décision en **barre collante en bas** (« Rejeter » / « Approuver »), désactivée avec sa raison quand le KYC manque.
- `<title>` « Passages en agence · Console Takussan » et « Demande de <nom> · Console Takussan ». Vocabulaire : plus de « Demandes d'upgrade », « individual → standard », « #4 », « RC », « Récap demande ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Prix et plan de l'abonnement | `offer` de l'API ; si `offer` est `null`, « Le plan du passage est indisponible : l'approbation sera refusée. » et « Approuver » désactivé | donnée (TCK-3080 : même résolution que l'approbation) |
| Noms, pièces, délais | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Décidable avant d'ouvrir** : la colonne KYC et l'action de la ligne viennent de `kyc_state`, jamais d'une seconde lecture par ligne.
- **La conséquence avant le geste** : « Approuver » dit le plan, le prix et la date avant le clic ; la confirmation reprend la même phrase.
- **Le geste avant le lien** : pages `'super_admin'` — « Réservé » pour `support` et `viewer` (TCK-3037), sans filtre ni table ; « Ouvrir sa fiche » et « Voir le KYC soumis » passent par l'inventaire. `ReviewActionsModal.tsx` (pour ce qui concerne les passages) quitte la liste d'exceptions de la garde à cliquet.
- **Pas de régression** (inventaire de l'audit) : statut dans l'URL (l'accueil lie `?status=pending`), dates de soumission, compte de résultats, lien vers la demande qui porte la requête de la liste (TCK-1744), pagination (20) ; récapitulatif complet (raison sociale, adresse fiscale, RCCM, NINEA, RIB, agents prévus) ; avis d'identifiants partagés (TCK-601) ; pièces en PDF ou « Aucun document attaché. » ; historique de l'agence (type actuel, créée le, biens publiés, autres demandes) et « Ouvrir la fiche agence » ; blocage d'« Approuver » sans KYC vérifié (TCK-1003) ; commentaire facultatif et compteur « n / 2000 » ; toasts ; pastille de la colonne invalidée ; décision tranchée lue (statut, date, par, commentaire).

## Delta à produire

- [x] File refaite (onglets, colonnes, actions contextuelles) ; demande refaite en deux colonnes avec barre de décision collante ; « Relancer pour le KYC » ; jetons de motif ; téléphone.
- [x] `generateMetadata` des deux pages.
- [x] Références gelées de `console-f09-passages` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — La file nomme chaque demandeur (« Aminata Ndiaye ») — aucun « User # » dans le DOM ; une demande au KYC « À compléter » porte « Relancer pour le KYC », une au KYC vérifié « Examiner ». Ablation : lire `submitted_by` seul → rouge.
- [x] AC2 — Demande au KYC vérifié : la colonne de décision dit « 25 000 F CFA par mois » (valeur d'`offer` du double d'API) **avant** tout clic ; « Approuver » ouvre la confirmation qui répète la phrase ; un `POST approve` part une fois.
- [x] AC3 — Demande au KYC à compléter : « Approuver » est désactivé et sa raison est lue par `getByText` ; « Relancer pour le KYC » appelle `remind-kyc` une fois puis affiche « Dernière relance : aujourd'hui » ; un refus `…remind_too_soon` se lit traduit.
- [x] AC4 — L'onglet par défaut envoie `filter[status]=pending` ; « Attend depuis » d'une demande tranchée est vide (`waiting_days: null`), pas « 21 jours ».
- [x] AC5 — `support` et `viewer` par URL sur la liste et sur une demande : « Réservé », zéro appel à `admin/agency-upgrade-requests*`. Ablation : retirer la garde de page → rouge.
- [x] AC7 — Non-régression (inventaire de l'audit) : `?status=pending` venu de l'accueil ; filtres de dates ; retour de la demande avec la requête de la liste (TCK-1744) ; avis d'identifiants partagés ; « Aucun document attaché. » ; historique de l'agence et « Ouvrir la fiche agence » ; commentaire « n / 2000 » ; pastille de la colonne invalidée après décision ; décision tranchée lue (statut, date, par, commentaire).
- [x] AC6 — À 390, la barre « Rejeter / Approuver » est visible sans défilement sur la demande ; la décision n'est plus « à plus de trois écrans ».

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3086.json` : les sept écrans de l'approche a, persona et route, état reproduit, rôles des composants de données, zones identiques (coque, barre de décision de TCK-3085), alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la visionneuse des statuts et la colonne de décision tiennent côte à côte ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le contrat d'API (TCK-3080) ; la décision instruite dans la file (approche B) ; la fusion dans la fiche d'agence (approche C).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **Fait** : file (`components/admin/super/passages/FileDesPassages.tsx`) à deux onglets dans l'URL (`?status=` vide/`pending` → « À décider », `decided` ou une issue → « Décidées »), action de ligne tirée de `kyc_state` seul, « Relancer pour le KYC » d'un geste ; demande en page (`DemandeDePassage.tsx`) à colonne de décision collante dès `xl`, `BarreDeDecision` (TCK-3085) sous `xl` ; pages serveur (garde + `generateMetadata`) ; `ReviewActionsModal` gagne titre, conséquence, note, motifs en jetons et compteur « n / 2000 » à l'approbation.
- **API (bloc `// TCK-3086`, additif, sans requête de plus en liste)** : `kyc_dossier_id`, `kyc_submitted_at` par ligne ; `agency.kyc_reviewed_at`, `agency.kyc_reviewer_name` au détail. Test `test_la_file_et_la_demande_disent_le_dossier_kyc`.
- **Preuves** : `__tests__/file.test.tsx` (12), `[id]/__tests__/demande.test.tsx` (9), `__tests__/garde.test.tsx` (3, vraie garde). Ablations : garde de la file et de la demande retirées → rouge ; nom lu sur `submitted_by` → rouge (AC1) ; « Approuver » sans condition KYC → rouge (AC3). Sans débordement à 1280, 1024, 768, 390.
- **Écarts assumés** : `<title>` « Demande de <nom> » posé au client (React 19) une fois la demande lue, le serveur rend « Demande de passage » (le nom exige la lecture journalisée) ; « Ouvrir sa fiche » et la ville du demandeur : la ville n'est pas servie par `show` ; l'aperçu de relance est le texte réel de la notification ; formulations neutres (« Relancez <nom> », genre inconnu) ; « Dernière relance » sous « Relancer ». `ReviewActionsModal` n'était déjà plus dans la liste d'exceptions de la garde à cliquet (il juge son geste par `<Geste>`).
- **Fidélité** : références gelées (21) ; fiche `fidelite/TCK-3086.json`. Relevés 1280 sur la base de dev (une seule demande, KYC absent) : a-0 30·18·26·3,16 % ; a-2 35·27·30·9,17 % ; a-5 24·7·10·1,65 % ; a-6 18·7·10·1,63 % — écarts dominés par les données ; écrans 1, 3, 4 non relevables sans données. AC-F2, F3, F5 non prouvés.

### Fidélité (passe du 2026-12-03)

Dernier relevé, après la dernière modification, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9).

| écran · appareil | conformes | écarts | absents | % pixels |
|---|---|---|---|---|
| console-f09-passages a-0 · telephone | 0 | 2 | 48 | 16.58 % |
| console-f09-passages a-0 · bureau-1440 | 31 | 17 | 26 | 2.54 % |
| console-f09-passages a-0 · bureau-1280 | 31 | 17 | 26 | 2.7 % |
| console-f09-passages a-2 · telephone | 0 | 10 | 52 | 24.17 % |
| console-f09-passages a-2 · bureau-1440 | 35 | 27 | 30 | 10.37 % |
| console-f09-passages a-2 · bureau-1280 | 35 | 27 | 30 | 9.82 % |
| console-f09-passages a-5 · telephone | 17 | 2 | 8 | 0.55 % |
| console-f09-passages a-5 · bureau-1440 | 24 | 7 | 10 | 1.37 % |
| console-f09-passages a-5 · bureau-1280 | 24 | 7 | 10 | 1.54 % |
| console-f09-passages a-6 · telephone | 14 | 3 | 10 | 0.58 % |
| console-f09-passages a-6 · bureau-1440 | 18 | 7 | 10 | 1.36 % |
| console-f09-passages a-6 · bureau-1280 | 18 | 7 | 10 | 1.53 % |

**Corrections de cette passe** : relance et « dernière relance » descendues au pied de la colonne de décision ; pied vide masqué quand le KYC est valide.

**Écarts acceptés ou restants** :
- écrans 1, 3 et 4 non relevés (déjà déclarés dans la fiche) ; une seule demande en base de dev, KYC absent ;
- aucune zone à contenu identique déclarée dans la fiche — AC-F4 sans mesure.

**Écarts de brique signalés** (même écart sur toutes les pages de la famille ; non corrigés ici — coque et briques sont à la passe de la famille 8) :
- `PageDeConsole` : `space-y-6` (21,6 px) entre l'en-tête et le contenu, contre `pt-5` (18 px) des maquettes ; au téléphone, l'en-tête de page (titre, sous-titre, actions) est rendu alors que les maquettes téléphone n'ont que la barre du haut.
- `Button` `sm` / `default` dans la console : 28,8 px, rayon 9 px, filet, 12,6 px, contre `BoutonConsole` (32 px, rayon 7,2 px, 13 px). Les pages de la famille le surchargent au cas par cas (`h-[2rem] px-3 text-ui`) là où cette passe l'a touché.
- `PuceDeFiltre` taille `sm` : 28,8 px contre 30 px.
- `DataTable` : cellules en `text-sm` (12,6 px) contre 13 px ; en-têtes 10,8 px, graisse 500, sans capitales ni interlettrage, contre 11 px, 600, capitales, 0,05 em (déjà motivé par TCK-2688 pour la casse).
- `StatusBadge` : 10,8 px et 21,6 px de haut contre la pastille de 12 px et 22 px.
- Icônes lucide : trait 1,5 partout contre 2 dans les maquettes.
- `Dialog` / `RecapitulatifDuGeste` : boîte centrée verticalement sur un voile flouté, contre la boîte posée à 64 px du haut sur un voile sans flou — d'où 79 à 91 % de pixels différents sur tout écran de dialogue (la boîte elle-même se compare par ses ancres).
- Barre d'onglets du téléphone (coque) : entrées et onglet actif différents de la maquette de la page (« Menu » actif au lieu de l'entrée de la famille).

Rapports (rideau, côte-à-côte, différence) : `takussan-web/.fidelite/TCK-3086/<page>/a-<écran>-<appareil>/` (non versionné).

AC-F2 et AC-F3 restent ouverts : les écarts de brique ci-dessus ne se corrigent pas dans la page, et les « absents » viennent pour l'essentiel des données de dev. AC-F4 ouvert : zone hors seuil ou non déclarée (voir ci-dessus). AC-F5 : le tableau ci-dessus.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 31 conformes · 17 écarts · 2,51 % (avant : 31 · 17 · 2,54 %) ; a-0 téléphone 0 conformes · 2 écarts · 15,4 % (avant : 0 · 6 · 16,57 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés frais après la dernière modification de la page (outil `scripts/fidelite/fidelite.mjs`, fiche `TCK-3086.json` qui étend `TCK-3036.json`), téléphone 390 × 844, bureau 1440 et 1280 × 900 (densité ×0,9), contre les références gelées. Les écrans non listés ne sont pas reproductibles (motif plus bas).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| passages a-0 · telephone | 0 | 6 | 17 · 33 | 16,21 | en-tête 8,06 |
| passages a-0 · 1440 | 67 | 25 | 8 · 12 | 2,45 | rail 0,09 · colonne 0,04 |
| passages a-0 · 1280 | 67 | 25 | 8 · 12 | 2,62 | rail 0,09 · colonne 0,04 |
| passages a-1 · telephone | 0 | 17 | 6 · 36 | 21,62 | en-tête 8,06 |
| passages a-1 · 1440 | 66 | 35 | 1 · 20 | 12,96 | rail 0,09 · colonne 0,04 |
| passages a-1 · 1280 | 66 | 35 | 1 · 20 | 10,97 | rail 0,09 · colonne 0,04 |
| passages a-2 · telephone | 0 | 13 | 10 · 42 | 23,55 | en-tête 8,06 |
| passages a-2 · 1440 | 66 | 36 | 0 · 24 | 10,43 | rail 0,09 · colonne 0,03 |
| passages a-2 · 1280 | 66 | 36 | 0 · 24 | 9,85 | rail 0,09 · colonne 0,03 |
| passages a-3 · telephone | 0 | 17 | 6 · 53 | 50,34 | en-tête 98,04 |
| passages a-3 · 1440 | 66 | 48 | 2 · 23 | 92,91 | rail 97,89 · colonne 98,32 |
| passages a-3 · 1280 | 66 | 48 | 2 · 23 | 92,2 | rail 97,89 · colonne 98,32 |
| passages a-5 · telephone | 27 | 9 | 0 · 8 | 3,41 | en-tête 0,01 · onglets 0 |
| passages a-5 · 1440 | 49 | 9 | 0 · 9 | 1,37 | rail 0,17 · colonne 0 |
| passages a-5 · 1280 | 49 | 9 | 0 · 9 | 1,54 | rail 0,17 · colonne 0 |
| passages a-6 · telephone | 22 | 9 | 0 · 9 | 3,41 | en-tête 0,01 · onglets 0,34 |
| passages a-6 · 1440 | 37 | 9 | 0 · 9 | 1,36 | rail 0,09 · colonne 0 |
| passages a-6 · 1280 | 37 | 9 | 0 · 9 | 1,53 | rail 0,09 · colonne 0 |

**État semé** (même fenêtre que TCK-3083) : « Fatou Sow » et son agence individuelle « Keur Fatou Immobilier » (KYC vérifié, RIB pro, demande de passage soumise la veille). File (écran 0), demande (1) et dialogue de rejet (3) relevés sur cette demande.

**Défauts corrigés** (`passages/FileDesPassages.tsx`, `passages/DemandeDePassage.tsx`, `passages/pieces.tsx`) : onglets « En cours / Décidées » à 14 px (`text-onglet`) ; « Approuver », « Rejeter… », « Relancer pour le KYC » à `md:px-3` ; coche d'« Approuver » à 10,8 px trait 2,5 ; têtes de bloc (« Identité de la société »…) en rangée de 48 px, titre 15 px `leading-normal` ; textes 13 px (`text-sm` → `text-ui`) dans la demande et la liste des conditions ; trait 2 des icônes (retour, chevrons, envoi, œil) ; `text-xs` → `text-detail`. La correction de `pieces.tsx` (conditions à 13 px) est postérieure au relevé semé des écrans 1 et 3 : ces deux lignes du tableau la précèdent.

**Écarts acceptés propres à la page** :
- **1 · Donnée** : demandeur, montants, historique.
- **2 · Brique** : écran 3 (dialogue de rejet), 92 à 93 % sous le voile de `ui/Dialog`.
- **4 · Choix assumé** (`## Livraison`) : blocs « Historique de l'agence », « Autres demandes », « Type actuel », « Adresse fiscale » du produit, absents de la maquette.

**Ce qui reste** :
- Écrans 1 et 2 au bureau, 10 à 13 % : aucune pièce des statuts attachée à la demande (« Aucun document attaché » contre la visionneuse remplie de la maquette). Il faudrait semer des pièces de statuts (fichiers) sur la demande.
- Téléphone, écrans 0 à 3 (0 conforme) : tête de page `PageDeConsole` (brique). Zone « en-tête du téléphone » à 8,06 % (coque, signalé).
- Écran 4 (file vide) : non reproductible sans modifier les demandes existantes.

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

Rapports : `takussan-web/.fidelite/CLO09/TCK-3086/` (non versionné).

AC-F2 et AC-F3 restent ouverts : pièces des statuts non semées, téléphone sous `PageDeConsole`. AC-F4 ouvert : « en-tête du téléphone » à 8,06 % (écrans 0 à 2).

#### En-tête de détail au téléphone (clôture du 2026-12-04, suite)

La demande se déclare à la barre de la coque : `DeclarerEnTete forme="detail"` au téléphone, titre = le **demandeur** (« Fatou Sow » de la maquette a-1 à a-3), repli = la liste quittée (`retourALaListe`) ; le lien « Retour aux demandes » ne vit plus qu'à partir de `md` (`DemandeDePassage.tsx`). Rapports : `takussan-web/.fidelite/DETAIL2/` (non versionné). Relevés du 2026-12-04, téléphone 390 × 844, `--attente 2500`, contre les références gelées.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | en-tête du téléphone |
|---|---|---|---|---|---|
| a-1 · téléphone (Fatou Sow semée) | 4 | 15 | 4 · 21 | 18,49 | **0,01** (8,06 avant) |
| a-2 · téléphone (demande 1 de la base) | 4 | 10 | 9 · 26 | 23,28 | 7,88 |

- a-1 relevé sur l'état semé (Fatou Sow, Keur Fatou Immobilier, KYC vérifié, demande d'hier), ajouté sous le verrou puis annulé (compte des tables identique, hors `jobs` passagers vidés par le worker).
- a-2 : 7,88 % = **1 · Donnée** — le titre est le demandeur de la base (« Admin Studio de Aminata ») contre « Fatou Sow » ; flèche, recherche, « ⋯ » aux mêmes coordonnées.
- Reste au téléphone, hors en-tête : la tête de `PageDeConsole` (société + sous-titre + pastille) rendue sous la barre, et la barre de décision du bas (« Rejeter » / « Approuver » 14 px contre 15, rayons 10 contre 8) — brique `BarreDeDecision` (TCK-3085), signalée.

AC-F2, F3, F4 : inchangés (non cochés) — l'en-tête est à 0,01 % là où la donnée est celle de la maquette, mais les autres restes ci-dessus et au bloc précédent tiennent.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f09-passages a-0) rail 0,09 %, colonne 0,03 % ; téléphone (f09-passages a-0). Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3086-*`.
