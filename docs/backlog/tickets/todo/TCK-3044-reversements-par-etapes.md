---
id: TCK-3044
title: "Reversements par étapes : onglets À approuver · À payer · Payés · Annulés · Tous, panneau latéral à chaîne nommée et geste unique, clôture en deux temps avec aperçu, agence toujours nommée"
status: todo
phase: P1
family: front
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-03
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
- [ ] AC6 — Le panneau s'ouvre visible sans défilement, focus dedans ; `Échap` le ferme et rend le focus à la ligne.
- [x] AC7 — L'onglet par défaut est « À payer » quand `actionable_by_me` = `{to_approve: 0, to_pay: 2}`.
- [x] AC8 — Au téléphone (390), aucun bouton de geste de reversement n'est rendu.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3044.json` : les douze écrans de l'approche a, persona et route, état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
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
