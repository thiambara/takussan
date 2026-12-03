---
id: TCK-3086
title: "Passages en agence : une file « À décider » qui dit avant d'ouvrir si l'on peut décider (demandeur nommé, KYC en colonne, attente), une demande en page avec les statuts à largeur utile et une colonne de décision collante qui dit la conséquence (abonnement Pro, prix) ; « Relancer pour le KYC » (décision 3b)"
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
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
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

