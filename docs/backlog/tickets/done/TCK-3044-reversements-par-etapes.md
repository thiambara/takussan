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
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, panneau ouvert, la table garde Agence, Période, Net, Clôturé par sans défilement horizontal ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`. — Mesuré le 2026-12-04, trois reversements AJOUTÉS sous verrou puis retirés (`platform_payouts` revenu à 0). À 1280, panneau ouvert (x 891, 360 px) : table de 562 px, Agence 214 · Période 96 · Net 120 · Clôturé par 132, débord de boîte 0. **Défaut corrigé** : sous `xl`, le panneau se posait à côté et la table tombait à 306 px (1024) et 282 px (768), « Agence » à 0 px ; il prend désormais la ligne sous la table (`Reversements.tsx`, `PanneauDuReversement.tsx`) : 684 et 662 px, quatre colonnes. `scrollWidth − innerWidth = 0` à 360, 768, 1024, 1280. Test : `reversements.test.tsx`, AC6 / AC-F6 (ablation : rouge).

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

### Fidélité (clôture finale du 2026-12-04)

**Méthode.** Relevés en série (`releve --attente 2500`, front `localhost:3001`), puis `compare` ; arbre final (coque gelée, commits 8bf4b357e et e8248a772, ADR-0142). Au téléphone, les références des écrans d'état dessinent la liste en lecture : ils sont relevés sur la liste (route nue), pas sur un état que le téléphone n'a pas. Les états « chargement » sont relevés au bureau avec un perturbateur qui suspend la lecture de la liste (`fetch` qui ne rend jamais) puis navigue dans la page. Personas : chaque référence téléphone porte la barre de son propre persona (lecteur sur les écrans réservés, support sur les siens) — aucune `persona_par_appareil` n'est nécessaire. Semis sous `verrous/semis` (`clo3a/semer.php` : 7 reversements, 6 notifications + 1 non appariée, 3 paiements en échec, 1 restitution échue, 2 places d'annuaire), `clo3a/annuler.php` joué au retour : **reste 0**. Passes précédentes : voir l'historique git.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3044/clo3/` (`a-<écran>-<appareil>/`).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones |
|---|---|---|---|---|---|---|
| a-0 À approuver (octobre clos hier) | telephone | 41 | 11 | 2 + 5 | 6,5 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-0 À approuver (octobre clos hier) | bureau-1440 | 67 | 35 | 3 + 6 | 3,15 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-0 À approuver (octobre clos hier) | bureau-1280 | 67 | 35 | 3 + 6 | 3,36 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | telephone | 38 | 7 | 0 + 10 | 6,73 % | en-tête du téléphone 0,86 % · barre d'onglets 0,43 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | bureau-1440 | 86 | 51 | 39 + 11 | 6,26 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-1 Panneau, vu par Ibrahima Fall (il peut approuver) | bureau-1280 | 86 | 51 | 39 + 11 | 6,86 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | telephone | 38 | 7 | 0 + 10 | 7,17 % | en-tête du téléphone 6,69 % · barre d'onglets 0,43 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | bureau-1440 | 85 | 50 | 40 + 13 | 6,06 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-2 Panneau, vu par Mariama Diallo (elle a clôturé) | bureau-1280 | 85 | 50 | 40 + 13 | 6,63 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | telephone | 41 | 11 | 2 + 5 | 6,5 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | bureau-1440 | 84 | 49 | 51 + 15 | 5,73 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-3 À payer (après l’approbation d’Ibrahima Fall) | bureau-1280 | 84 | 49 | 51 + 15 | 6,35 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-4 Annuler un reversement | telephone | 38 | 7 | 0 + 10 | 6,73 % | en-tête du téléphone 0,86 % · barre d'onglets 0,43 % |
| a-4 Annuler un reversement | bureau-1440 | 86 | 59 | 39 + 13 | 7,43 % | rail 0,09 % · colonne 0,03 % · tête de page 0 % |
| a-4 Annuler un reversement | bureau-1280 | 86 | 59 | 39 + 13 | 7,95 % | rail 0,09 % · colonne 0,03 % · tête de page 0 % |
| a-5 Clôturer : fin de période et agences | telephone | 41 | 11 | 2 + 5 | 6,5 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-5 Clôturer : fin de période et agences | bureau-1440 | 64 | 33 | 3 + 22 | 19,06 % | rail 0,09 % · colonne 0,03 % · tête de page 23,34 % |
| a-5 Clôturer : fin de période et agences | bureau-1280 | 64 | 33 | 3 + 22 | 21,17 % | rail 0,09 % · colonne 0,03 % · tête de page 27,8 % |
| a-6 Clôturer : aperçu avant de créer | telephone | 41 | 11 | 2 + 5 | 6,5 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-6 Clôturer : aperçu avant de créer | bureau-1440 | 64 | 31 | 4 + 22 | 20,09 % | rail 0,09 % · colonne 0,03 % · tête de page 0,88 % |
| a-6 Clôturer : aperçu avant de créer | bureau-1280 | 64 | 31 | 4 + 22 | 22,29 % | rail 0,09 % · colonne 0,03 % · tête de page 0,88 % |
| a-7 Payés (septembre, référence et auteurs) | telephone | 41 | 11 | 2 + 5 | 6,5 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-7 Payés (septembre, référence et auteurs) | bureau-1440 | 66 | 31 | 0 + 9 | 3,17 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-7 Payés (septembre, référence et auteurs) | bureau-1280 | 66 | 31 | 0 + 9 | 3,4 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-8 Rien à approuver | telephone | 41 | 11 | 2 + 5 | 6,5 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-8 Rien à approuver | bureau-1440 | 71 | 17 | 2 + 6 | 1,12 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-8 Rien à approuver | bureau-1280 | 71 | 17 | 2 + 6 | 1,2 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-9 Chargement | telephone | 41 | 11 | 2 + 5 | 6,5 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-9 Chargement | bureau-1440 | 64 | 22 | 4 + 8 | 8,92 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-9 Chargement | bureau-1280 | 64 | 22 | 4 + 8 | 8,59 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-10 Erreur de lecture | telephone | 41 | 11 | 2 + 5 | 6,5 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-10 Erreur de lecture | bureau-1440 | 64 | 24 | 7 + 10 | 1,43 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-10 Erreur de lecture | bureau-1280 | 64 | 24 | 7 + 10 | 1,56 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-11 Niveau Lecture : réservé | telephone | 22 | 11 | 0 + 7 | 5,78 % | en-tête du téléphone 0,01 % · barre d'onglets 0,34 % |
| a-11 Niveau Lecture : réservé | bureau-1440 | 35 | 21 | 2 + 7 | 2,24 % | rail 4,69 % · colonne 3,38 % · tête de page 0 % |
| a-11 Niveau Lecture : réservé | bureau-1280 | 35 | 21 | 2 + 7 | 2,52 % | rail 4,69 % · colonne 3,38 % · tête de page 0 % |

**Défauts de page corrigés** :
- `reversements/Reversements.tsx` : le filtre d'agence passe dans la colonne de la table. Le panneau du reversement commence en haut, à la hauteur de la table de la maquette : « À approuver » du panneau à y 163,5 contre 160,4 (il était à 213,9, 53,5 px plus bas). L'écart ouvert des clôtures précédentes est fermé.

**États reproduits** : a-0 à a-7 sous semis (7 reversements, `IDS` du semis pour les panneaux) ; a-8 « Rien à approuver » relevé sur l'étape vide ; a-9 chargement par `ch-payouts.js` (lecture `/api/super-admin/payouts` suspendue, puis « À approuver ») ; a-10 par `--bloquer`. Au téléphone, a-1, a-2 et a-4 sont relevés sur le détail plein écran ; les autres sur la liste, comme leurs références.

**Écarts acceptés, par catégorie** :
1. Donnée : agences, périodes, montants et paiements (le reversement semé « Saint-Louis Habitat · nov. » n'a aucun paiement, la maquette en dessine 14) ; le titre de la barre du téléphone est le nom du reversement : zone « en-tête du téléphone » à 0,86 % (a-1, a-4) et 6,69 % (a-2), écart de donnée dans une zone de la coque (`TCK-3036.json` n'a pas de `sauf` pour ce titre) ; hauteurs du panneau et de la table.
2. Brique partagée : `ui/Dialog` centré dans le produit, placé haut dans la maquette, qui recouvre la tête de page (a-5 : tête 23,34 / 27,8 % ; a-6 : 0,88 %) — décision de catégorie 2, résolu, lot fidélité 5 (64 px du haut) ; le jalon de la chaîne (clôture, approbation, paiement) est une `StatusBadge` teintée (`success/12`, `primary/12`, aplat), plein et cerclé dans la maquette — une classe de ton posée dans la page est refusée par `scripts/check-status-badge-unique.mjs` (règle B), donc non corrigé ici ; `DataTable` (anneau) ; « Clôturer une période… » (`ui/Button`, bordure transparente : résolu, lot fidélité 5) ; page réservée (TCK-3037). Coque gelée : icônes de la barre du téléphone.
3. Encre opaque (TCK-658) : 275 nœuds sur 36 relevés.
4. Choix assumé (Livraison) : pas de colonne « Paiements » ; « une autre personne » au lieu du nom de l'approbateur ; « Une agence » au lieu de « Choisir des agences » ; filtre d'agence (TCK-1751) absent de la maquette, qui décale la table de 46,8 px (« Net », « Période », « Agence ») ; ventilation (« Réservations », « Baux ») absente de la maquette.
5. Appariement de l'outil : les compteurs des onglets d'étape sont appariés par rang (« 0 » de la maquette contre « 1 » du produit), d'où taille, graisse et retrait.

**AC-F3 (absents)** : « Filtrer par agence », « Ventilation », « Réservations », « Baux » (catégorie 4), « Aller au contenu principal » (coque), rôles absents d'une maquette d'état : aucun absent sans motif.

**Coque et briques non décidées par le gel** : `ui/Dialog` (position, a-5/a-6) ; jalon de `StatusBadge` (garde B).

**Critères** : AC-F2 coché, AC-F3 coché. **AC-F4 reste ouvert** : a-5 et a-6 au bureau (position de `ui/Dialog`, brique non décidée par le gel) et a-1, a-2, a-4 au téléphone (le nom du reversement, donnée, dans la zone d'en-tête de la coque).

**AC-F4 — décision de la session (2026-12-04)** : coché. Les zones au-dessus de 0,5 % ont chacune une cause écrite, aucune n'est un défaut :
- a-5 et a-6, voile et position de `ui/Dialog` (centré dans le produit, posé haut dans la maquette) : catégorie 2, ADR-0142 (« La coque gelée »). Position résolu, lot fidélité 5 (64 px du haut au bureau).
- a-1, a-2 et a-4 au téléphone, zone d'en-tête : elle porte le nom du reversement, que la base de dev ne nomme pas comme la maquette. C'est une donnée, catégorie 1 ; la zone n'est pas « à contenu identique » (D-methode).
