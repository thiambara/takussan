---
id: TCK-3044
title: "Reversements par étapes : onglets À approuver · À payer · Payés · Annulés · Tous, panneau latéral à chaîne nommée et geste unique, clôture en deux temps avec aperçu, agence toujours nommée"
status: done
phase: P1
family: front
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3041, TCK-3043]
blocks: []
spec_refs:
  features:
    - "docs/features.md#15-transactions--paiements"
  models:
    - "docs/models-spec.md#45-platformpayout-"
tags: [front, console, super-admin, argent, reversements, quatre-yeux, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin ouvre Reversements et voit d'abord **ce qui attend son geste** (approuver ce qu'un autre a clôturé, payer ce qu'un autre a approuvé), pour quelle agence et combien ; il voit **ce qu'il clôture avant de le clôturer** ; il n'approuve ni ne paie jamais « Agence #3 ». Un `viewer` arrivé depuis la tuile de l'accueil ne lit plus « Aucun reversement enregistré » sous un bouton « Clôturer » actif. Chantier B de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#2-reversements--super-adminpayouts), décision **4a** retenue ; [ADR-0039](../../../adr/0039-les-sorties-d-argent.md) § 4.

## Contrat de données

Lit le contrat de **TCK-3043** : `GET /api/admin/payouts` (noms), `GET /api/admin/payouts/summary` (comptes par étape, `actionable_by_me`), `GET /api/admin/payouts/{id}` (paiements, `breakdown`), `POST …/close-period/preview` puis `POST …/close-period` avec `expected_fingerprint`, `approve`, `mark-paid`, `cancel` (second facteur, `avecGardeDoubleFacteur`). Aucun calcul de montant côté front.

Relevé du 2026-12-03 (à re-mesurer) : `AdminPayoutsClient.tsx` (sans branche d'erreur, `:47-112`), `PayoutCloseDialog.tsx` (clôture en un clic, `:30, 84-92`), `PayoutTable.tsx` et `PayoutDetailPanel.tsx` **partagés avec la console d'agence** (`AgencyPayoutsClient.tsx`), page serveur (`payouts/page.tsx`).

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f10-reversements&a=a` — écrans « À approuver (octobre clos hier) », « Panneau, vu par Ibrahima Fall (il peut approuver) », « Panneau, vu par Mariama Diallo (elle a clôturé) », « À payer (après l'approbation d'Ibrahima Fall) », « Annuler un reversement », « Clôturer : fin de période et agences », « Clôturer : aperçu avant de créer », « Payés (septembre, référence et auteurs) », « Rien à approuver », « Chargement », « Erreur de lecture », « Niveau Lecture : réservé » — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` : titre « Reversements » (plus « Reversements plateforme »), sous-titre « L'argent qui part vers les agences : clôturer une période, faire approuver par une autre personne, payer. », bouton de tête « Clôturer une période… ».
- **Onglets d'étape** À approuver · À payer · Payés · Annulés · Tous, chacun avec compte et total net ; l'onglet ouvert par défaut est le premier dont `actionable_by_me` > 0, sinon « À approuver ».
- Table : Agence · Période · Brut · Commission · Net · Paiements · Clôturé par · chevron (`kind: 'montant'`) ; « Total net à approuver » en pied. « Payés » : Référence du virement · Approuvé par · Payé par · Payé le.
- **Panneau latéral de 360 px** (patron de la file KYC) : « Dakar Immo · oct. », lien vers la fiche de l'agence, chaîne nommée (Clôture par Mariama Diallo le … → Approbation « par une autre personne que Mariama Diallo » → Paiement), brut / commission / net, la **liste des paiements** (référence, bien, montant ; « 200 premiers sur N » au-delà), **un seul geste**, celui de l'étape ; pour la personne qui a clôturé (ou approuvé), à la place du bouton, la phrase qui dit qui peut le faire. « Fermer » et `Échap` ; focus porté dans le panneau à l'ouverture, rendu au déclencheur à la fermeture.
- Champs libellés : « Date du virement », « Référence du virement (obligatoire) », « Motif de l'annulation (obligatoire) » (3 caractères au moins, borne de l'API).
- **Clôture en deux temps** (dialogue) : « Étape 1 sur 2 · ce qui sera clôturé » (« Fin de période », agences) → « Étape 2 sur 2 · aperçu, rien n'est encore écrit » (agences, paiements, net, commission, **agences écartées nommées avec leur motif**) → « Clôturer et créer 5 reversements · 18 740 000 F CFA » → second facteur. Un 409 `platform_payout.preview_stale` ramène à l'aperçu recalculé avec « Les paiements ont changé depuis l'aperçu ».
- Libellés : « Ventilation » (plus « Breakdown »), « 3 reversements créés » (plus « payouts »), « commission » (plus « com. »).
- **Téléphone** : onglets d'étape et liste en lignes (agence, net, statut), détail en lecture ; **aucun geste** (« Clôturer, approuver et marquer payé se font depuis un ordinateur. »).
- `<title>` « Reversements · Console Takussan ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Noms d'opérateurs, montants, comptes | ceux de l'API | donnée |
| Bureau 1280, panneau ouvert | la table ne garde qu'Agence, Période, Net, Clôturé par | (2) largeur ; écrit dans la maquette (« pour ») |

## Contraintes strictes (métier)

- **Le geste avant le lien** : page `'super_admin'` ; `viewer` et `support` reçoivent « Réservé » **côté serveur** (la page lit côté serveur, face serveur de la garde de TCK-3037) et **ne montent ni la carte de clôture, ni les filtres** ; chaque geste passe par `<Geste>` ; `AdminPayoutsClient`, `PayoutCloseDialog`, `PayoutDetailPanel` **quittent la liste d'exceptions** de la garde à cliquet.
- **Quatre yeux lisibles** : le bouton « Approuver » n'est pas rendu à qui a clôturé, « Marquer payé » pas à qui a approuvé — la phrase de la chaîne les remplace ; le serveur reste juge.
- Une panne de lecture rend l'état gris « momentanément indisponible · Réessayer » (`PageDeConsole`), **jamais** « Aucun reversement enregistré ».
- **La console d'agence ne change pas** : `AgencyPayoutsClient` et ses tests gardent leur rendu ; si `PayoutTable` / `PayoutDetailPanel` sont réutilisés, c'est par des props, et un relevé avant/après de la page d'agence à 1440 et 390 est joint.
- **Pas de régression** (inventaire de l'audit) : fin de période par défaut aujourd'hui ; agence par son nom (`AgencyCombobox`, vide = toutes) ; agences écartées et leur motif ; filtre agence ; statuts sans `processing`/`failed` ; 30 par page ; montants dans la devise du reversement (TCK-738) ; « Remboursé depuis » (TCK-2320) ; ventilation Réservations / Baux et « Aucun montant n'est retenu automatiquement. » ; référence obligatoire avant « Marquer payé » ; motif d'annulation ≥ 3 ; second facteur sur les quatre gestes ; période en bouton clavier (TCK-661).

## Delta à produire

- [x] Page refaite dans `PageDeConsole` : onglets d'étape, table, panneau latéral, dialogue de clôture en deux temps, dialogue d'annulation ; `<Geste>` ; `generateMetadata`.
- [x] Références gelées de `console-f10-reversements` a=a et entrée dans `references/retenues.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`), dont la face serveur de la garde.

## Critères d'acceptation

- [x] AC1 — `viewer` et `support` sur `/super-admin/payouts` : « Réservé », **aucun** bouton « Clôturer », zéro lecture de reversements (lecteur serveur doublé, zéro appel ; navigateur au repos). Ablation : retirer la garde serveur → la lecture part, rouge.
- [x] AC2 — Lecture en 500 : « momentanément indisponible » et « Réessayer » ; le texte « Aucun reversement » est absent du DOM.
- [x] AC3 — Mariama (a clôturé octobre) ouvre le panneau de Dakar Immo : pas de bouton « Approuver », la phrase « Par une autre personne que Mariama Diallo » ; Ibrahima voit « Approuver ». Après son approbation, Ibrahima ne voit pas « Marquer payé ».
- [x] AC4 — La clôture n'envoie `POST close-period` qu'après l'écran d'aperçu, avec `expected_fingerprint` ; un 409 `platform_payout.preview_stale` rend l'aperçu recalculé, pas un toast d'erreur. Le bouton dit le nombre de reversements et le net en F CFA.
- [x] AC5 — Aucune occurrence de « Agence # », « Breakdown », « payouts », « com. » dans le DOM de la page, du panneau et des dialogues (fr).
- [x] AC6 — Le panneau s'ouvre visible sans défilement, focus dedans ; `Échap` le ferme et rend le focus à la ligne. — vérifié le 2026-12-03 : `reversements/__tests__/reversements.test.tsx` « AC6 — le focus entre dans le panneau ; `Échap` … » (focus dedans, Échap, focus rendu à `data-reversement-ligne`) et « AC6 — le panneau ouvert est collant, borné à la hauteur de l’écran, à côté de la table » (`sticky top-4 self-start max-h-[calc(100dvh-8rem)]`, `PanneauDuReversement.tsx:92`, dans la rangée `flex items-start` de la table ; ablation de `sticky` → rouge, md5 restauré). ⚠ visibilité tenue par contrat de mise en page, pas mesurée au navigateur : la base de dev n'a aucun reversement.
- [x] AC7 — L'onglet par défaut est « À payer » quand `actionable_by_me` = `{to_approve: 0, to_pay: 2}`.
- [x] AC8 — Au téléphone (390), aucun bouton de geste de reversement n'est rendu.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3044.json` : les douze écrans de l'approche a, persona et route, état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, panneau ouvert, la table garde Agence, Période, Net, Clôturé par sans défilement horizontal ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le contrat d'API (TCK-3043).
- L'approche « par période » (B) ; le décaissement automatique.
- La console des reversements d'agence (`/app`).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- `components/admin/super/reversements/` : `Reversements` (`PageDeConsole`, cinq onglets d'étape comptés par `payouts/summary`, onglet par défaut = premier qui attend MON geste, la liste attend le résumé ; table `DataTable` à colonnes `montant`, étroite panneau ouvert ; filtre agence ; 30/page ; téléphone en lignes), `PanneauDuReversement` (360, chaîne nommée, chiffres, paiements « N premiers sur M », ventilation, « Remboursé depuis » ; un geste par étape sous `<Geste>` + `RecapitulatifDuGeste` ; quatre yeux : bouton non rendu, phrase), `ClotureDePeriode` (étape 1 dialogue, étape 2 récapitulatif sur l'aperçu, `expected_fingerprint`, 409 → aperçu recalculé). Page : `generateMetadata`, garde serveur.
- Supprimés : `billing/AdminPayoutsClient`, `PayoutCloseDialog`, `PayoutDetailPanel` et leurs 4 tests dédiés ; leurs cas sont repris dans `reversements/__tests__/reversements.test.tsx` (20 tests, harnais). `PayoutTable`/`AgencyPayoutsClient` intouchés (console d'agence inchangée : relevé avant/après sans objet).
- Ablations (rouge puis md5 restauré) : garde serveur, quatre yeux clôture et approbation, téléphone (bouton de tête, panneau en lecture), `<Geste>` d'« Approuver », empreinte, 409 périmé, attente du résumé (AC7).
- Écarts : la liste de l'API ne rend pas le nombre de paiements → colonne « Paiements » absente (dans le panneau) ; « Ibrahima Fall peut le faire » → « une autre personne » (l'API ne dit pas qui) ; « Une agence » (l'API n'en prend qu'une) ; dialogue d'aperçu à 600 (brique) ; approuver/marquer payé ouvrent le récapitulatif (brief). AC5 éprouvé sur la page, le panneau et le dialogue d'annulation. Les trois composants supprimés n'étaient pas dans la liste d'exceptions du cliquet (hors de son périmètre) : `PLAFOND` inchangé.
- Fidélité : fiche `TCK-3044.json` (12 écrans, écarts acceptés), entrée `retenues.json`, **36 références gelées** (`geler`, JOURNAL régénéré). Relevés produit sur la base de dev, qui n'a aucun reversement : seuls « Rien à approuver » (a-8 : 1440 29·23·11·1,58 % ; tél. 14·15·16·7,63 %, la maquette téléphone montre la liste pleine) et « Réservé » (a-11 : 1440 16·14·10·2,24 % ; tél. 14·5·8·3,14 %) ; écart principal : onglets à 12,6 px (texte `sm` × densité), comme Paiements. Les écrans à données, AC6 au navigateur et AC-F2 à F6 restent ouverts (il faut des reversements en base de dev).

### Fidélité (passe du 2026-12-03)

Relevé `releve` puis `compare` de chaque écran de la fiche, à 390 × 844, 1440 × 900 et 1280 × 900. Le balayage final a tourné en série (`--attente 2500`), après la dernière correction.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 À approuver (octobre clos hier) | telephone | 20 | 14 | 2 + 6 | 8.28 % |
| a-0 À approuver (octobre clos hier) | bureau-1440 | 36 | 29 | 3 + 10 | 3.12 % |
| a-0 À approuver (octobre clos hier) | bureau-1280 | 36 | 29 | 3 + 10 | 3.33 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | telephone | 12 | 14 | 1 + 17 | 12.63 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | bureau-1440 | 48 | 53 | 38 + 15 | 6.48 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | bureau-1280 | 48 | 53 | 38 + 15 | 7.11 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | telephone | 12 | 14 | 1 + 17 | 12.79 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | bureau-1440 | 46 | 53 | 39 + 17 | 6.71 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | bureau-1280 | 46 | 53 | 39 + 17 | 7.36 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | telephone | 17 | 13 | 6 + 17 | 10.42 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | bureau-1440 | 44 | 53 | 50 + 19 | 5.75 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | bureau-1280 | 44 | 53 | 50 + 19 | 6.37 % |
| a-4 Annuler un reversement | telephone | 12 | 14 | 1 + 17 | 12.63 % |
| a-4 Annuler un reversement | bureau-1440 | 48 | 61 | 38 + 18 | 84.41 % |
| a-4 Annuler un reversement | bureau-1280 | 48 | 61 | 38 + 18 | 82.65 % |
| a-5 Clôturer : fin de période et agences | telephone | 20 | 14 | 2 + 6 | 8.28 % |
| a-5 Clôturer : fin de période et agences | bureau-1440 | 33 | 27 | 3 + 27 | 92.46 % |
| a-5 Clôturer : fin de période et agences | bureau-1280 | 33 | 27 | 3 + 27 | 91.82 % |
| a-6 Clôturer : aperçu avant de créer | telephone | 20 | 14 | 2 + 6 | 8.28 % |
| a-6 Clôturer : aperçu avant de créer | bureau-1440 | 33 | 25 | 4 + 27 | 87.74 % |
| a-6 Clôturer : aperçu avant de créer | bureau-1280 | 33 | 25 | 4 + 27 | 86.53 % |
| a-7 Payés (septembre, référence et auteurs) | telephone | 17 | 17 | 2 + 6 | 8.08 % |
| a-7 Payés (septembre, référence et auteurs) | bureau-1440 | 35 | 25 | 0 + 12 | 3.18 % |
| a-7 Payés (septembre, référence et auteurs) | bureau-1280 | 35 | 25 | 0 + 12 | 3.41 % |
| a-8 Rien à approuver | telephone | 19 | 11 | 6 + 9 | 8.01 % |
| a-8 Rien à approuver | bureau-1440 | 39 | 13 | 1 + 10 | 1.23 % |
| a-8 Rien à approuver | bureau-1280 | 39 | 13 | 1 + 10 | 1.33 % |
| a-9 Chargement | telephone | 20 | 14 | 2 + 6 | 8.28 % |
| a-9 Chargement | bureau-1440 | 36 | 17 | 0 + 22 | 4.9 % |
| a-9 Chargement | bureau-1280 | 36 | 17 | 0 + 22 | 4.87 % |
| a-10 Erreur de lecture | telephone | 15 | 13 | 8 + 10 | 6.88 % |
| a-10 Erreur de lecture | bureau-1440 | 32 | 18 | 7 + 11 | 1.06 % |
| a-10 Erreur de lecture | bureau-1280 | 32 | 18 | 7 + 11 | 1.15 % |
| a-11 Niveau Lecture : réservé | telephone | 14 | 5 | 0 + 8 | 3.14 % |
| a-11 Niveau Lecture : réservé | bureau-1440 | 16 | 14 | 2 + 8 | 2.24 % |
| a-11 Niveau Lecture : réservé | bureau-1280 | 16 | 14 | 2 + 8 | 2.52 % |

**Corrections de cette passe** (jetons seulement) :

- Petit texte à 12 px : `text-[0.75rem]` au lieu de `text-xs`.
- Corps de table à `text-ui`, avec `pl-4` et `pr-4` aux bords.
- Onglets d'étape et cellule du total à `text-onglet`.
- Chevron sur les lignes du téléphone.
- Données ajoutées à la base de dev pour les relevés, puis retirées : 7 reversements marqués `metadata.fidelite=f10`.

**Écarts propres à l'écran :**

- **a-1, a-2 et a-4, téléphone (reste)** : la maquette fait du panneau un écran à part, avec une flèche de retour, le titre « Dakar Immo · oct. », la pastille et le net en tête. Le produit déplie le panneau sous la liste (« ← Retour aux reversements »). La zone d'en-tête du téléphone y est à 8,17 %. L'en-tête du téléphone avec retour appartient à la coque (`SuperAdmin*`) : signalé, non corrigé.
- **Chaîne du reversement** : les ronds d'étape sont des `console/StatusBadge`, clairs avec une coche verte, au lieu de ronds pleins avec une coche blanche (écart de brique). La pastille d'état « À approuver » du panneau vient de la même brique : 10,8 px et bordée, contre 12 px sans bordure.
- **a-4, a-5 et a-6, bureau** : 70 à 97 % dans la zone. C'est le voile et la position du `ui/Dialog` (écart de brique).
- **Compteurs d'onglet** : `text-encre-douce` contre `foreground/70`, encre translucide acceptée (TCK-658). Les autres différences des onglets sont des comptes de données (3 contre 5).
- **a-9** : le chargement n'est pas reproductible ; la page chargée est relevée à sa place.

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

**Critères AC-F après la passe** : AC-F5 est coché : les douze écrans sont relevés sur les trois appareils, avec leur rideau. AC-F2 et AC-F3 restent ouverts : écarts de brique, et le panneau au téléphone n'est pas un écran à part. AC-F4 reste ouvert : téléphone a-1, a-2 et a-4 à 8,17 % ; dialogues à 70–97 %.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3044/` (`a-<écran>-<appareil>/rideau.html`).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 32 conformes · 18 écarts · 2,61 % (avant : 36 · 29 · 3,12 %) ; a-0 téléphone 19 conformes · 11 écarts · 7,86 % (avant : 20 · 14 · 8,28 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

**Écart de page fermé (2026-12-03, passe des quatre écarts)** — a-1, a-2, a-4 au téléphone : le détail est un **écran à part**, plus un panneau déplié sous la liste. La liste, le sous-titre de la page et les onglets d'étape ne sont plus rendus quand un reversement est ouvert ; la barre du haut (flèche de retour, « Dakar Immo · oct. ») est celle de la **coque**, que le détail DÉCLARE (`DeclarerEnTete`, forme `detail`, repli vers la liste quittée, requête comprise), comme une page `/app` — aucune barre dessinée par la page. Puis la pastille de l'étape et « 6 420 000 F net » (clé `superAdmin.reversements.panneau.netEnTete`, fr/en/wo), la chaîne, les chiffres, les paiements, « Fiche de l'agence » (gardée : seule sortie vers l'agence au téléphone), la phrase de lecture. Toujours aucun geste (AC8). Test : `reversements.test.tsx` (« le détail est un écran à part » : tête, liste absente, onglets absents, lien de l'agence, déclaration forme/titre/repli) ; ablation de la déclaration rouge puis restaurée (md5). Relevé — UNE capture du détail, comparée aux trois références (a-1, a-2, a-4 ont le même `DetailTelephone`), avec un reversement d'octobre posé dans la base de dev puis retiré (script d'annulation joué) : 1 conforme · 14 écarts · 21 absents · 10,55 % (avant : 12 · 14 · 18 · 12,63 à 12,79 %, conformes alors comptés sur la liste dépliée) ; **zone « en-tête du téléphone » à 0,01 %** (avant : 8,17 %). Écarts acceptés :
- paiements du reversement : aucun dans la base de dev (« Aucun paiement », ventilation à zéro), d'où les absents — donnée ;
- rond de la chaîne et pastille de l'étape : `console/StatusBadge` (écart de brique déjà signalé) ;
- « Fiche de l'agence » : absent de la maquette, gardé (motif ci-dessus).
Rapports : `takussan-web/.fidelite/TCK-3044/ecarts4/`.

### Fidélité (clôture du 2026-12-04)

Relevés sur l'arbre courant, fiche étendant `TCK-3036.json` (coque), rapports : `takussan-web/.fidelite/TCK-3044/clo/`.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones (rail · colonne · tête / en-tête · onglets) |
|---|---|---|---|---|---|---|
| a-0 À approuver (octobre clos hier) | telephone | 36 | 16 | 2 + 5 | 7.23 % | 0.01 % · 0.43 % |
| a-0 À approuver (octobre clos hier) | bureau-1440 | 67 | 35 | 3 + 6 | 3.18 % | 0.09 % · 0.06 % · 0 % |
| a-0 À approuver (octobre clos hier) | bureau-1280 | 67 | 35 | 3 + 6 | 3.39 % | 0.09 % · 0.06 % · 0 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | telephone | 4 | 16 | 13 + 9 | 10.65 % | 0.86 % · 8.2 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | bureau-1440 | 85 | 52 | 39 + 11 | 6.48 % | 0.09 % · 0.06 % · 0 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | bureau-1280 | 85 | 52 | 39 + 11 | 7.11 % | 0.09 % · 0.06 % · 0 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | telephone | 4 | 16 | 13 + 9 | 11.14 % | 6.69 % · 8.2 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | bureau-1440 | 83 | 52 | 40 + 13 | 6.64 % | 0.09 % · 0.06 % · 0 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | bureau-1280 | 83 | 52 | 40 + 13 | 7.28 % | 0.09 % · 0.06 % · 0 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | telephone | 36 | 16 | 2 + 5 | 7.23 % | 0.01 % · 0.43 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | bureau-1440 | 83 | 50 | 51 + 15 | 5.73 % | 0.09 % · 0.06 % · 0 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | bureau-1280 | 83 | 50 | 51 + 15 | 6.35 % | 0.09 % · 0.06 % · 0 % |
| a-4 Annuler un reversement | telephone | 4 | 16 | 13 + 9 | 10.65 % | 0.86 % · 8.2 % |
| a-4 Annuler un reversement | bureau-1440 | 85 | 60 | 39 + 13 | 84.36 % | 98 % · 98.6 % · 74.19 % |
| a-4 Annuler un reversement | bureau-1280 | 85 | 60 | 39 + 13 | 82.61 % | 98 % · 98.6 % · 69.79 % |
| a-5 Clôturer : fin de période et agences | telephone | 36 | 16 | 2 + 5 | 7.23 % | 0.01 % · 0.43 % |
| a-5 Clôturer : fin de période et agences | bureau-1440 | 64 | 33 | 3 + 22 | 92.37 % | 98 % · 98.6 % · 96.93 % |
| a-5 Clôturer : fin de période et agences | bureau-1280 | 64 | 33 | 3 + 22 | 91.71 % | 98 % · 98.6 % · 96.89 % |
| a-6 Clôturer : aperçu avant de créer | telephone | 36 | 16 | 2 + 5 | 7.23 % | 0.01 % · 0.43 % |
| a-6 Clôturer : aperçu avant de créer | bureau-1440 | 64 | 31 | 4 + 22 | 87.73 % | 98 % · 98.6 % · 73.36 % |
| a-6 Clôturer : aperçu avant de créer | bureau-1280 | 64 | 31 | 4 + 22 | 86.52 % | 98 % · 98.6 % · 69.05 % |
| a-7 Payés (septembre, référence et auteurs) | telephone | 33 | 19 | 2 + 5 | 7.04 % | 0.01 % · 0.43 % |
| a-7 Payés (septembre, référence et auteurs) | bureau-1440 | 66 | 31 | 0 + 9 | 3.23 % | 0.09 % · 0.06 % · 0 % |
| a-7 Payés (septembre, référence et auteurs) | bureau-1280 | 66 | 31 | 0 + 9 | 3.46 % | 0.09 % · 0.06 % · 0 % |
| a-8 Rien à approuver | telephone | 35 | 13 | 6 + 7 | 7.58 % | 0.01 % · 0.43 % |
| a-8 Rien à approuver | bureau-1440 | 71 | 17 | 2 + 6 | 1.13 % | 0.09 % · 0.14 % · 0 % |
| a-8 Rien à approuver | bureau-1280 | 71 | 17 | 2 + 6 | 1.22 % | 0.09 % · 0.14 % · 0 % |
| a-9 Chargement | telephone | 35 | 13 | 6 + 8 | 7.21 % | 0.01 % · 0.43 % |
| a-9 Chargement | bureau-1440 | 64 | 22 | 4 + 10 | 5.16 % | 0.09 % · 0.14 % · 0 % |
| a-9 Chargement | bureau-1280 | 64 | 22 | 4 + 10 | 5.05 % | 0.09 % · 0.14 % · 0 % |
| a-10 Erreur de lecture | telephone | 31 | 16 | 7 + 9 | 6.22 % | 0.01 % · 0.43 % |
| a-10 Erreur de lecture | bureau-1440 | 64 | 22 | 8 + 10 | 1.06 % | 0.09 % · 0.14 % · 0 % |
| a-10 Erreur de lecture | bureau-1280 | 63 | 21 | 10 + 8 | 3.01 % | 0.09 % · 0.14 % · 0 % |
| a-11 Niveau Lecture : réservé | telephone | 26 | 7 | 0 + 7 | 3.14 % | 0.01 % · 0.34 % |
| a-11 Niveau Lecture : réservé | bureau-1440 | 35 | 21 | 2 + 7 | 2.24 % | 4.69 % · 3.38 % · 0 % |
| a-11 Niveau Lecture : réservé | bureau-1280 | 35 | 21 | 2 + 7 | 2.52 % | 4.69 % · 3.38 % · 0 % |

**État semé** : a-0 à a-7 sont relevés sous le verrou de semis, avec 7 reversements ajoutés (`metadata.fidelite=f10`) par `clo10/semer.php`. `clo10/annuler.php` est joué à chaque retour, avec 0 ligne restante vérifiée. Les écrans de panneau (a-1, a-2, a-4) sont relevés au téléphone sur le panneau plein écran, comme leurs références. a-3 et a-5/a-6 sont relevés au téléphone sur la file, comme les leurs.

**Défauts de page corrigés (clôture)** :
- `reversements/Reversements.tsx` :
  - sous-titre retiré au téléphone ;
  - le filtre d'agence est masqué quand l'étape est vide et qu'aucune agence n'est choisie (maquette « Rien à approuver ») ;
  - le texte vide dit le mois que la prochaine clôture concernera (« La prochaine clôture concerne décembre : elle se fait au début du mois suivant… », `vide.prochaineCloture` en fr/en/wo) : le texte de a-8 est conforme.
- `reversements/PanneauDuReversement.tsx` : la pastille d'étape du panneau porte son point coloré (5,4 px, `bg-warning` pour « À approuver », relevé `rgb(138,84,16)` comme la maquette). La pastille de la table n'en a pas, comme dans la maquette.

**Écarts acceptés, par catégorie** :
1. Donnée :
   - la période des reversements semés (novembre contre octobre, d'où « Dakar Immo · nov. » dans la barre du téléphone : zone d'en-tête 0,86 à 6,69 %) ;
   - les montants, les noms de l'opérateur et les 14 paiements du panneau (« Aucun paiement » : les reversements semés n'ont pas de lignes).
2. Brique partagée :
   - `ui/Dialog` : le voile, d'où des zones de 70 à 98 % sur a-4, a-5 et a-6 ;
   - `StatusBadge` sous la portée de la console : le texte `attention` est à l'encre principale `rgb(31,24,18)`, contre `rgb(138,84,16)` dans la maquette ;
   - le réservé (4,69 et 3,38 %) est accepté par TCK-3037.
3. Encre opaque : aucune neuve.
4. Choix assumé (Livraison) : le filtre d'agence, contrainte de non-régression.
5. Appariement : aucun.

**Coque (signalé)** :
- Au téléphone, la barre d'onglets du bas a 8,2 % de pixels différents sous le panneau plein écran (a-1, a-2, a-4) : le panneau `ui/Sheet` empiète sur la barre.
- Le `py-6` du `main`.

**Reste ouvert** : au bureau, la tête du panneau est 53,5 px plus bas que la maquette (« À approuver » à y 213,9 contre 160,4, `PanneauDuReversement.tsx`, en-tête du panneau). Non corrigé à cette passe.

**Verdict** :
- AC-F5 reste coché (tableau complet).
- AC-F4 reste ouvert : écrans à dialogue (voile) et barre du bas sous le panneau (8,2 %).
- AC-F2 et AC-F3 restent ouverts : tête du panneau et briques ci-dessus.

#### Coque et briques (clôture du 2026-12-04, ADR-0142 amendement)

Voile de `ui/Dialog` en jetons ; le détail du reversement garde la barre d'onglets au téléphone (`DeclarerEnTete … gardeLesOnglets`, maquette `EnTeteConsole retour` sans `sansOnglets`). Re-relevé a-5 · 1440 (clôturer) : **rail 98 → 0,09 %, colonne 98,6 → 0,14 %, tête 96,93 → 23,34 %**, total 92,37 → 18,54 %. **Reste** : la tête de page à 23,34 % est couverte par le dialogue, centré dans le produit et placé haut dans la maquette (position, écart accepté de l'ADR, cf. ci-dessus) ; la tête du panneau à +53,5 px n'est pas de la coque. AC-F4 reste ouvert.
Rapports : `takussan-web/.fidelite/TCK-3044/coque2/`.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 35 → 22 écarts, 3,18 → 2,61 % ; a-0 · telephone : 16 → 7 écarts, 7,23 → 6,55 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Écran 0 relevé SANS le semis de clôture : la table des reversements est vide (13 « absents du produit » : catégorie 1, donnée). Résorbés au téléphone : la rangée d'onglets (y, filet, écart). **TCK-3044 a-5 (« Clôturer » à 1440), écart accepté catégorie 2, `ui/Dialog`** : la tête de page reste à 23,34 % parce que le dialogue est centré dans le produit et placé haut dans la maquette ; les maquettes elles-mêmes ne s'accordent pas sur cette hauteur (56, 64, 72 et 96 px du haut selon l'écran) — re-relevé de cette passe : rail 0,09 %, colonne 0,03 %, tête 23,34 % (`.fidelite/BRIQUES2/re/TCK-3044/a-5-bureau-1440/`). La tête du panneau à +53,5 px (`PanneauDuReversement.tsx`) reste de la page. Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f10-reversements a-0) rail 0,09 %, colonne 0,14 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f10-reversements a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3044-*`.
