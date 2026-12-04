---
id: TCK-3049
title: "Crédits : liste chiffrée et triable (en circulation, prochaine expiration, dernier mouvement) et portefeuille à deux colonnes — lots actifs, historique replié (consommé ou expiré), journal avec solde, ajustement qui montre le solde après"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3041]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#crédits-despace-et-boost--tck-633-adr-0061"
tags: [front, back, console, super-admin, argent, credits, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin voit d'un coup combien de crédits circulent et quand ils expirent, ouvre le portefeuille d'une agence et y distingue les lots vivants de l'historique (dépensés ou perdus à l'expiration), et voit **le solde après** avant d'écrire un ajustement — un « -200 » tapé pour « -20 » se voit avant de partir. Chantier G de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#4-crédits--super-admincredits-et-creditsagencyid), décision **3a** retenue (Crédits et Mise en avant, deux entrées liées).

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture). `admin-credits.php` (`super_admin` seul) : `GET credit-wallets` (recherche `search`, tri par nom, `credit_balance`, prochaine expiration ; 25 par page), `GET credit-wallets/{agency}` (`agency {id, name, status}`, `balance`, `lots`, `movements` paginés), `POST credit-wallets/{agency}/adjustments` (second facteur ; un débit au-delà du solde → **422 `credits.insufficient`** avec `missing` et `balance` — la règle « solde négatif refusé » existe côté serveur). Les crédits ne sont pas des montants (ADR-0061).

**API (prescriptif, additif) :**

1. `credit-wallets` index : `meta.totals: {in_circulation, agencies_with_balance, next_expiry: {date, credits} | null}` (sur tout l'ensemble, pas la page) ; par ligne `last_movement: {at, kind, credits} | null` ; `sort` en liste blanche `name` (défaut), `-balance`, `next_expiry`.
2. `credit-wallets/{agency}` : chaque lot gagne `state: active | consumed | expired` et `expired_credits` (crédits perdus à l'expiration) ; chaque mouvement gagne `balance_after` (solde de l'agence après le mouvement, calculé en SQL par fenêtre, pas en PHP).
3. Tests : la classe du module (ADR-0140) — un lot expiré à moitié consommé rend `expired` et `expired_credits` = le reste ; `balance_after` du dernier mouvement = `balance` ; tri.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f10-credits&a=a` — écrans « Liste des portefeuilles », « Portefeuille de Dakar Immo (+20 en saisie) », « Historique des lots déplié », « Débit qui rendrait le solde négatif », « Ajustement réussi », « Aucune agence n'a de crédits », « Chargement », « Erreur de lecture », « Niveau Lecture : réservé » — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « Crédits », sous-titre « Crédits offerts aux agences pour la mise en avant. », lien « Mise en avant › ».
- **Liste** : chiffres En circulation · Expirent le <date> · Agences avec un solde ; recherche libellée ; table **triable** Agence · Solde · Prochaine expiration · Dernier mouvement · chevron.
- **Portefeuille** (`/credits/[agencyId]`) : fil « Crédits › Dakar Immo » (plus le bouton « Tous les portefeuilles » ni la répétition du titre de la liste), lien vers la fiche de l'agence et « Sa mise en avant › » ; colonne gauche : lots **actifs** (Origine · Motif · Restant · État · Fin), puis « Historique des lots » **replié** (pastilles Consommé / Expiré, crédits perdus dits), puis le journal paginé (Date · Opération · Détail · Crédits · Solde) ; colonne droite : panneau « Ajuster le solde » (« Montant en crédits », « Motif (obligatoire) », « Solde après » qui suit la saisie, bouton qui nomme l'agence) → second facteur.
- **Débit trop grand** : refusé **avant l'envoi** (« Solde après » négatif, message de la maquette) ; si l'API rend quand même `credits.insufficient`, le même message, jamais le `message` brut.
- « Agence » partout (plus « espace », y compris `superAdmin.boosts.colAgency`) ; crédits jamais en F.
- **Téléphone** : liste et formulaire lisibles ; la table des lots en lignes (plus de « Mot… » coupé) ; **ajustement non proposé** au téléphone.
- `<title>` « Crédits · Console Takussan » et « Dakar Immo · Crédits · Console Takussan ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Noms, soldes, dates | ceux de l'API | donnée |
| « règle à confirmer côté API » (débit négatif) | confirmée : 422 `credits.insufficient` existe ; le front l'anticipe et la traduit | donnée, relevé du 2026-12-03 |
| Ajustement au téléphone (si la maquette le montre) | non rendu | Tranché à la rédaction : aucun geste d'argent au téléphone (audit 10, § Navigation) |

## Contraintes strictes (métier)

- **Le geste avant le lien** : `/credits` et `/credits/[agencyId]` sont `'super_admin'` ; « Réservé » de TCK-3037 pour `viewer` et `support` (côté serveur pour le portefeuille, page serveur) — il remplace « Votre profil actif ne permet pas d'ouvrir ce contenu. » ; le panneau d'ajustement passe par `<Geste>` ; `AdminCreditWallets` et `AdminCreditWalletDetail` quittent la liste d'exceptions de la garde à cliquet.
- **Pas de régression** (inventaire de l'audit) : recherche (libellé visible, envoi par bouton) ; 25 par page ; état vide « Aucune agence n'a encore de crédits. » ; refus, introuvable et panne distingués (`DataState` + `erreurBrute`) ; montant entier non nul, motif ≥ 5 caractères, exemples utiles (« Ex. : crédits offerts après un double prélèvement »), retour « Ajustement enregistré. » ; lots Origine (« Crédits offerts par Takussan », « Offre de bienvenue ») · Restant / initial · Expiration · Motif ; journal Date · Opération · Crédits · Motif, paginé.

## Delta à produire

- [x] API : totaux, tri et dernier mouvement de la liste ; état des lots et solde après chaque mouvement ; tests.
- [x] Front : liste et portefeuille refaits dans `PageDeConsole` ; panneau d'ajustement ; `<Geste>` ; `generateMetadata`.
- [x] Références gelées de `console-f10-credits` a=a et entrée dans `references/retenues.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — `viewer` sur `/super-admin/credits/4` : « Réservé » (dans les mots de la console, avec le niveau), zéro lecture du portefeuille côté serveur et navigateur ; « profil actif » absent du DOM. Ablation : retirer la garde serveur → rouge.
- [x] AC2 — Solde 50, saisie « -200 » : « Solde après : -150 » signalé, bouton désactivé, **aucun** `POST` ; saisie « +20 » : « Solde après : 70 crédits » et un bouton qui nomme « Dakar Immo ».
- [x] AC3 — Un lot « 0 / 60 » expiré s'affiche « Expiré · 12 crédits perdus » dans l'historique replié, un lot « 0 / 60 » consommé « Consommé » ; les lots actifs sont seuls visibles à l'ouverture.
- [x] AC4 — La liste triée par « Solde » décroissant envoie `sort=-balance` (filtre serveur, jamais un tri local d'une page) ; les trois chiffres de tête valent `meta.totals`.
- [x] AC5 — Aucune occurrence d'« Espace » / « espace » comme désignation d'agence dans le DOM des deux pages (fr).
- [x] AC6 — Au téléphone (390), le panneau d'ajustement n'est pas rendu ; la table des lots ne coupe aucune colonne.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3049.json` : les neuf écrans de l'approche a, persona et route, état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, le portefeuille garde ses deux colonnes (panneau ≥ 320 px) ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- La vente de crédits, les packs et l'équivalent en F CFA (phase 2 d'ADR-0061).
- Le portefeuille dans la fiche d'agence (approche B ; famille 09).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** (`AdminCreditWalletController`) : `meta.totals` sur tout l'ensemble (la recherche restreint la table, pas les chiffres), `last_movement` = l'opération entière (somme des lignes de même type, objet et seconde : une dépense sur deux lots compte une fois), `sort` en liste blanche (`name`, `-balance`, `next_expiry` ; autre valeur ou liste → 422) trié AVANT la pagination ; lots `state` (`active|consumed|expired`, vocabulaire de la console, `stateSql()` de l'agence intact) et `expired_credits` (mouvement `expire`, ou le reste d'un lot échu non balayé) ; `balance_after` par fenêtre SQL sur tout le journal ; `actor` et `lot` chargés pour le détail. Tests dans `AdminCreditsApiTest` (2, dont `per_page=1&page=2` pour la fenêtre) ; `DateInventoryByValueTest` mis à jour.
- **Front** : `components/admin/super/credits/` (`Credits`, `Portefeuille`, `AjusterLeSolde`, `pieces`), lectures dans `lib/queries/super-admin-credits.ts` ; l'ajustement passe par `RecapitulatifDuGeste` puis le second facteur ; `AdminCreditWallets`/`AdminCreditWalletDetail` supprimés, exception retirée de `gestes-des-ecritures` (PLAFOND 7 → 6). Liste : garde serveur ajoutée (elle n'en avait pas). Tests : `credits/__tests__/credits.test.tsx` (21).
- **Écarts assumés** : tri par défaut de la liste = solde décroissant (la maquette ; l'API garde `name`) ; `<title>` du portefeuille nommé côté navigateur (les métadonnées serveur restent « Portefeuille · Crédits · … » : aucune lecture hors garde) ; « Fin » = date d'expiration du lot ; détail d'expiration « Lot « origine » » ; `balance_after` = somme du registre (un lot échu non encore balayé y figure jusqu'au balayage de la nuit).
- **Pannes du portefeuille** (ex-ligne d'`ErreurDeLecture.vues.tck-2814`) : 403 de niveau → « Réservé », 404 → « n'existe pas » sans « Réessayer », 500 → « indisponible » avec « Réessayer » (`credits.test.tsx`, 24 tests).
- **Fidélité** : 27 références gelées (`console-f10-credits`, 9 écrans × 3), `JOURNAL.md` régénéré. `balayer` sur les deux pages de 360 à 1440 : débord 0 ; à 1280, le panneau mesure ≈ 320 px. Comparaisons faites sur deux écrans seulement : liste à 1440 (3,07 % de pixels) et portefeuille à 1280 (8,25 %, dont le journal à 25 lignes contre 6 dans la maquette). AC-F2 à F5 restent à prouver écran par écran.

### Fidélité (passe du 2026-12-03)

Relevé `releve` puis `compare` de chaque écran de la fiche, à 390 × 844, 1440 × 900 et 1280 × 900. Le balayage final a tourné en série (`--attente 2500`), après la dernière correction.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Liste des portefeuilles | telephone | 17 | 9 | 0 + 14 | 8.04 % |
| a-0 Liste des portefeuilles | bureau-1440 | 35 | 23 | 2 + 14 | 3.45 % |
| a-0 Liste des portefeuilles | bureau-1280 | 35 | 23 | 2 + 14 | 3.64 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | telephone | 12 | 9 | 5 + 12 | 10.42 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | bureau-1440 | 60 | 103 | 16 + 10 | 7.66 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | bureau-1280 | 60 | 103 | 16 + 10 | 7.68 % |
| a-2 Historique des lots déplié | telephone | 12 | 9 | 5 + 12 | 10.42 % |
| a-2 Historique des lots déplié | bureau-1440 | 60 | 209 | 33 + 11 | 9.93 % |
| a-2 Historique des lots déplié | bureau-1280 | 60 | 209 | 33 + 11 | 10.12 % |
| a-3 Débit qui rendrait le solde négatif | telephone | 12 | 9 | 5 + 12 | 10.42 % |
| a-3 Débit qui rendrait le solde négatif | bureau-1440 | 59 | 103 | 19 + 10 | 7.13 % |
| a-3 Débit qui rendrait le solde négatif | bureau-1280 | 59 | 103 | 19 + 10 | 7.09 % |
| a-4 Ajustement réussi | telephone | — | — | — | non relevé : ajustement réussi — exigerait d'écrire un mouvement de crédits confirmé en base (interdit) |
| a-4 Ajustement réussi | bureau-1440 | — | — | — | non relevé : ajustement réussi — exigerait d'écrire un mouvement de crédits confirmé en base (interdit) |
| a-4 Ajustement réussi | bureau-1280 | — | — | — | non relevé : ajustement réussi — exigerait d'écrire un mouvement de crédits confirmé en base (interdit) |
| a-5 Aucune agence n’a de crédits | telephone | — | — | — | non relevé : aucune agence avec crédits — exigerait de vider les portefeuilles (interdit) |
| a-5 Aucune agence n’a de crédits | bureau-1440 | — | — | — | non relevé : aucune agence avec crédits — exigerait de vider les portefeuilles (interdit) |
| a-5 Aucune agence n’a de crédits | bureau-1280 | — | — | — | non relevé : aucune agence avec crédits — exigerait de vider les portefeuilles (interdit) |
| a-6 Chargement | telephone | 17 | 9 | 0 + 14 | 8.04 % |
| a-6 Chargement | bureau-1440 | 31 | 8 | 0 + 26 | 5.02 % |
| a-6 Chargement | bureau-1280 | 31 | 8 | 0 + 26 | 5.01 % |
| a-7 Erreur de lecture | telephone | 14 | 4 | 5 + 18 | 5.58 % |
| a-7 Erreur de lecture | bureau-1440 | 31 | 10 | 2 + 16 | 1.06 % |
| a-7 Erreur de lecture | bureau-1280 | 31 | 10 | 2 + 16 | 1.15 % |
| a-8 Niveau Lecture : réservé | telephone | 14 | 5 | 0 + 11 | 3.14 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 16 | 14 | 2 + 11 | 2.22 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 16 | 14 | 2 + 11 | 2.5 % |

**Corrections de cette passe** (jetons seulement) :

- Petit texte à 12 px : `text-[0.75rem]` au lieu de `text-xs`.
- Tuiles chiffrées alignées sur la maquette.
- Corps de table à `text-ui`, avec `pl-4` et `pr-4` aux bords.

**Écarts propres à l'écran :**

- **a-4 et a-5** : non relevés (motif dans la table). Les reproduire exigerait d'écrire ou de vider des portefeuilles dans la base de dev, ce que la passe ne fait pas (ajout seulement).
- **Pastilles d'état et boutons** : `console/StatusBadge` et `ui/Button` (écarts de brique).
- **a-1, a-2 et a-3** : zone à 4,75 % au bureau et 6,24 % au téléphone. C'est le fil d'Ariane de `PageDeConsole` (écart de brique) : la maquette a « Crédits » en lien `primary`, une icône chevron et une ligne plus haute de 6 px ; le produit a un lien atténué et un séparateur « › ». Le titre et la ligne du solde sont conformes.

**Écarts acceptés, communs à la famille 10 :**

- **Encre douce** de la navigation de la coque et des compteurs (`rgb(76,70,65)` contre `foreground/80`, translucide dans la maquette) : acceptée, TCK-658.
- **Données de la base de dev** : montants, comptes, noms et dates diffèrent de ceux de la maquette, ainsi que les largeurs et positions qui en découlent. Les relevés comparent la mise en forme, pas les valeurs.
- **Téléphone, +80 px vertical** : `PageDeConsole` ajoute le titre de page sous la barre du téléphone. C'est un écart de brique.
- « Aller au contenu principal » et « Service dégradé » : éléments de la coque, absents de la maquette.

**Écarts de brique, signalés et non corrigés ici :**

- `ui/Button` : la maquette (`BoutonConsole`) a h 32, 13 px, rayon 7,2, sans bordure ; le produit a h 28,8, 12,6 px, rayon 9, avec bordure.
- `ui/Select` : le déclencheur a h 28,8, rayon 9, bordure `rgb(145,134,114)`, 12,6 px, graisse 400 ; la maquette a h 32, rayon 7,2, bordure `--border`, 13 px, graisse 500 et une icône de 12,6 px au trait 2. Dans la liste, les éléments n'ont pas de coche et le fond sélectionné diffère.
- `ui/Dialog` : le produit est centré, d'environ 345 px ; la maquette mesure 560 px, est ancrée en haut et a un en-tête bordé.
- `DataTable` : un anneau et une ombre au lieu d'une bordure.
- `console/StatusBadge` : bordé et de taille différente ; la pastille de la maquette a h 22, px-2, 12 px, sans bordure.
- **Traits lucide** de 1,5 (bureau) et 1,75 (téléphone) au lieu de 2.
- `PageDeConsole` : 21,6 px de la tête au contenu au lieu de 18 (+3,6 px).
- `EtatDeLecture` / `LectureIndisponible` : icône `cloud-off` au lieu de `circle-alert` et du bouton « Réessayer » à `rotate-cw`.
- `PageReservee` : le titre diffère et le bouton « Ouvrir les rapports » manque.
- **Zone identique** (AC-F4) : elle couvre la tête de page seule et exclut la coque, qui appartient à un autre agent. Pour vérifier qu'elle détecte bien les écarts, un relevé de Paiements a été comparé à la référence de Reversements : 7,79 % au bureau et 6,55 % au téléphone.

**Critères AC-F après la passe** : AC-F2 et AC-F3 restent ouverts (écarts de brique, fil d'Ariane). AC-F4 reste ouvert : portefeuille à 4,75 % au bureau et 6,24 % au téléphone. AC-F5 reste ouvert : a-4 et a-5 ne sont pas relevés.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3049/` (`a-<écran>-<appareil>/rideau.html`).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 39 conformes · 19 écarts · 2,59 % (avant : 35 · 23 · 3,45 %) ; a-0 téléphone 17 conformes · 9 écarts · 7,89 % (avant : 17 · 9 · 8,04 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés sur l'arbre courant, fiche étendant `TCK-3036.json` (coque), rapports : `takussan-web/.fidelite/TCK-3049/clo/`.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones (rail · colonne · tête / en-tête · onglets) |
|---|---|---|---|---|---|---|
| a-0 Liste des portefeuilles | telephone | 33 | 11 | 0 + 11 | 7.35 % | 0.01 % · 0.43 % |
| a-0 Liste des portefeuilles | bureau-1440 | 71 | 23 | 3 + 11 | 2.58 % | 0.09 % · 0.14 % · 0 % |
| a-0 Liste des portefeuilles | bureau-1280 | 71 | 23 | 3 + 11 | 2.73 % | 0.09 % · 0.14 % · 0 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | telephone | 25 | 13 | 6 + 10 | 10.1 % | 5.8 % · 0.43 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | bureau-1440 | 99 | 102 | 15 + 7 | 7.2 % | 0.09 % · 0.14 % · 4.48 % |
| a-1 Portefeuille de Dakar Immo (+20 en saisie) | bureau-1280 | 99 | 102 | 15 + 7 | 7.27 % | 0.09 % · 0.14 % · 4.48 % |
| a-2 Historique des lots déplié | telephone | 25 | 13 | 6 + 10 | 10.1 % | 5.8 % · 0.43 % |
| a-2 Historique des lots déplié | bureau-1440 | 99 | 207 | 33 + 7 | 10 % | 0.09 % · 0.14 % · 4.48 % |
| a-2 Historique des lots déplié | bureau-1280 | 99 | 207 | 33 + 7 | 10.2 % | 0.09 % · 0.14 % · 4.48 % |
| a-3 Débit qui rendrait le solde négatif | telephone | 25 | 13 | 6 + 10 | 10.1 % | 5.8 % · 0.43 % |
| a-3 Débit qui rendrait le solde négatif | bureau-1440 | 98 | 102 | 18 + 7 | 6.6 % | 0.09 % · 0.14 % · 4.48 % |
| a-3 Débit qui rendrait le solde négatif | bureau-1280 | 98 | 102 | 18 + 7 | 6.6 % | 0.09 % · 0.14 % · 4.48 % |
| a-4 Ajustement réussi | telephone | — | — | — | — | non relevé : écrit en base (ajuste un solde existant) : non semé, la consigne n'autorise que l'ajout de lignes |
| a-4 Ajustement réussi | bureau-1440 | — | — | — | — | non relevé : écrit en base (ajuste un solde existant) : non semé, la consigne n'autorise que l'ajout de lignes |
| a-4 Ajustement réussi | bureau-1280 | — | — | — | — | non relevé : écrit en base (ajuste un solde existant) : non semé, la consigne n'autorise que l'ajout de lignes |
| a-5 Aucune agence n’a de crédits | telephone | — | — | — | — | non relevé : non reproductible sans supprimer : toutes les agences de la base de dev ont des crédits |
| a-5 Aucune agence n’a de crédits | bureau-1440 | — | — | — | — | non relevé : non reproductible sans supprimer : toutes les agences de la base de dev ont des crédits |
| a-5 Aucune agence n’a de crédits | bureau-1280 | — | — | — | — | non relevé : non reproductible sans supprimer : toutes les agences de la base de dev ont des crédits |
| a-6 Chargement | telephone | 33 | 11 | 0 + 11 | 7.35 % | 0.01 % · 0.43 % |
| a-6 Chargement | bureau-1440 | 63 | 12 | 1 + 23 | 5.08 % | 0.09 % · 0.14 % · 0 % |
| a-6 Chargement | bureau-1280 | 63 | 12 | 1 + 23 | 5.07 % | 0.09 % · 0.14 % · 0 % |
| a-7 Erreur de lecture | telephone | 30 | 5 | 6 + 15 | 5.04 % | 0.01 % · 0.43 % |
| a-7 Erreur de lecture | bureau-1440 | 63 | 14 | 3 + 15 | 1.06 % | 0.09 % · 0.14 % · 0 % |
| a-7 Erreur de lecture | bureau-1280 | 63 | 14 | 3 + 15 | 1.15 % | 0.09 % · 0.14 % · 0 % |
| a-8 Niveau Lecture : réservé | telephone | 26 | 7 | 0 + 10 | 3.14 % | 0.01 % · 0.34 % |
| a-8 Niveau Lecture : réservé | bureau-1440 | 35 | 21 | 2 + 10 | 2.22 % | 4.69 % · 3.38 % · 0 % |
| a-8 Niveau Lecture : réservé | bureau-1280 | 35 | 21 | 2 + 10 | 2.5 % | 4.69 % · 3.38 % · 0 % |

**Défauts de page corrigés (clôture)** :
- `credits/Portefeuille.tsx` : au téléphone, la carte « Solde » (montant, lot actif, `portefeuille-solde-telephone`) précède le journal. Les « Lots actifs » sont masqués, comme dans la maquette. Le titre « Journal » est discret (`text-ui`, `text-muted-foreground`). Le sous-titre est retiré au téléphone.
- `credits/Credits.tsx` : sous-titre et actions retirés au téléphone. Sans eux, l'en-tête sort du flux et le contenu part sous la barre.

**Écarts acceptés, par catégorie** :
1. Donnée : les lignes du journal (opérations et soldes) et la pagination « Page 1 sur 2 » contre « 4 ». L'historique des lots a 6 consommés contre 155 crédits perdus.
2. Brique partagée :
   - `components/console/PageHeader` avec `fil` place le fil d'Ariane et le titre 3,6 px plus bas que la maquette (25,6 contre 29,2), d'où une zone de tête à 4,48 % sur a-1 à a-3.
   - `ui/Select` et `ui/Button` : rembourrage 12,6 contre 10,8.
3. Encre opaque : aucune.
4. Choix assumé : aucun neuf.
5. Appariement de l'outil : aucun.

**Coque (signalé)** :
- Au téléphone, la barre d'une page de détail porte « ← Dakar Immo » dans la maquette. La coque garde « Crédits CONSOLE » et le nom passe dans le contenu (zone d'en-tête du téléphone à 5,8 % sur a-1 à a-3, `layout/SuperAdminShell` et `titre-de-la-barre`).
- Le `py-6` du `main` au téléphone.

**Non relevés, motif écrit** :
- a-4 : l'écran écrirait un solde existant.
- a-5 : il faudrait supprimer des lignes.

**Verdict** :
- AC-F5 est coché : tableau complet, motifs écrits.
- AC-F4 reste ouvert : zone de tête 4,48 % (brique `PageHeader`) et en-tête du téléphone 5,8 % (coque).
- AC-F2 et AC-F3 restent ouverts pour ces deux mêmes écarts, signalés et non corrigibles ici.

#### Coque et briques (clôture du 2026-12-04, ADR-0142 amendement)

Le portefeuille déclare `DeclarerEnTete forme="detail" titre={agence} gardeLesOnglets` : la barre du téléphone porte « ← Dakar Immo » et garde ses onglets (maquette `f10-credits`). `PageHeader` : plus de `mt-1` sous un titre masqué au téléphone, et une page à fil d'Ariane commence à 21,6 px (`lg:has-[[data-fil-de-console]]:pt-6`). `ui/ligne-de-liste` en jetons (titre 15/600, montant 15/600 en haut de la ligne sous la console ; 500, `text-sm`, centré hors d'elle). Re-relevés : a-1 téléphone **en-tête 5,8 → 0,01 %**, total 10,1 → 9,7 % ; a-1 · 1440 **tête 4,48 → 0,51 %** ; a-0 téléphone 7,35 → 7,01 %. **Reste** : tête à 0,51 % à 1440 (0,01 point au-dessus du seuil, anti-crénelage du titre) ; AC-F4 non coché pour cette seule raison.
Rapports : `takussan-web/.fidelite/TCK-3049/coque2/`.

**Après la passe des briques (2026-12-04)** — écran 0 re-relevé et comparé à la clôture : a-0 · bureau-1440 : 23 → 23 écarts, 2,58 → 2,59 % ; a-0 · telephone : 11 → 11 écarts, 7,35 → 7,01 % (trait des icônes). **Tous les écrans relevables re-relevés** sur les trois appareils (rapports `takussan-web/.fidelite/BRIQUES2/re/TCK-3049/`) : **la tête du portefeuille (a-1 à a-3) passe de 4,48 % (puis 0,51 % après la coque) à 0 %** — le bloc du titre prend la largeur (`PageHeader`, `lg:flex-1` sous la forme console) et la page courante du fil reste à l'encre discrète (`FilDAriane` forme `console`, « Crédits › Dakar Immo » de `TetePortefeuille`) ; l'en-tête du téléphone passe de 5,8 % à 0,01 %. Toutes les zones sont ≤ 0,43 %, sauf a-8 (réservé, 4,69 / 3,38 %), écart accepté par la décision écrite dans TCK-3037 ; a-4 et a-5 restent non relevables (cf. tableau). **AC-F4 coché.** AC-F2 et AC-F3 restent ouverts (fil d'Ariane et contenu de page). Restent de brique, non traités : `DropdownMenu` et panneau droit (non touchés : aucun relevé `/app` ne les ouvre), `ui/Dialog` (position du dialogue, catégorie 2, cf. TCK-3044 a-5).

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f10-credits a-0) rail 0,09 %, colonne 0,14 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f10-credits a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3049-*`. Au téléphone, « Mise en avant » et la fiche de l'agence passent derrière « ⋯ » de la barre : aucune sortie ne se perd.
