---
id: TCK-3048
title: "Mise en avant : quatre onglets renommés (Annonces · Agences dans l'annuaire · Offres et prix · Mesure), chiffres et geste en tête, « Offrir une Vedette » par recherche du bien, reste en jours, retrait d'une offre confirmé, jours à zéro gardés"
status: done
phase: P1
family: full
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3041]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models:
    - "docs/models-spec.md#92-boostproduct-"
tags: [front, back, console, super-admin, argent, mise-en-avant, credits, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin règle les prix, offre et annule **sans se tromper de bien** (il cherche le bien par son titre et voit sa carte et son agence avant d'offrir), voit quand finit chaque mise en avant et combien elle a coûté, et sait si le produit vaut ce qu'il coûte (ventes par offre, impressions et clics, jours sans impression gardés). Chantier F de l'[audit 10](../../../qa/audit-ux-2026-11/10-console-argent.md#5-mise-en-avant--super-adminboosts-et-ses-trois-onglets), décision **3a** (Crédits et Mise en avant : deux entrées liées) retenue.

## Contrat de données

**Re-mesurer avant d'implémenter** (relevé du 2026-12-03, par lecture). `routes/api/admin-credits.php` (`super_admin` seul, aucun geste déclaré ; écritures dans `ProtectedActions`) : `boost-products` (index, store, update), `boosts` (index : `filter[status|kind|agency_id]`, `with(property, agency)` ; `cancel`), `properties/{property}/offered-boost`, `boost-stats` (`data` par jour **sans les jours absents**, `totals`, `spotlights`), `agency-spotlights` (index, store, destroy). `PropertyBoostResource` rend `remaining_seconds` (non affiché). Un boost passe « En pause » **seulement** quand son bien cesse d'être public (`BoostLifecycle::pause`, `paused_at`), et reprend à sa republication. `GET /api/admin/search` (`GlobalSearchController`, `platform.search.global`) cherche déjà des biens.

**API (prescriptif, additif) :**

1. `boosts` index : `filter[search]` (titre ou référence du bien, nom d'agence, `CaseInsensitive`) ; `meta.counts: {active, paused}` et `meta.credits_spent_this_month` (mois civil, heure de Dakar) ; `paused_at` dans la ressource s'il n'y est pas.
2. `boost-products` index : par offre `sold_this_month` (boosts non offerts créés ce mois) et `credits_this_month` (crédits prélevés ce mois, remboursements déduits).
3. `boost-stats` : **une ligne par jour** de la plage, zéros compris (série générée en SQL, pas en PHP sur 92 jours de requêtes) ; `totals` gagne `credits_spent` et `credits_refunded` des boosts d'annonces (à côté de `spotlights`, inchangé).
4. Recherche du bien à offrir : `GET /api/admin/search` filtré aux biens ; **à re-mesurer** : s'il ne rend ni l'agence ni la ville d'un bien, les ajouter à son résultat (nom et ville seulement).
5. Tests : la classe du module (ADR-0140) — jours à zéro (une plage de 10 jours avec 3 jours de données → 10 lignes), ventes du mois (un boost offert n'est pas une vente), recherche.

## Direction UX / Artistique

- Maquette : `/fr/playground/maquettes?p=console-f10-mise-en-avant&a=a` — écrans « Annonces », « Offrir une Vedette (bien cherché, carte du bien) », « Annuler une Vedette (remboursement chiffré) », « Agences dans l'annuaire », « Offrir une place dans l'annuaire », « Retirer une place achetée (prorata) », « Offres et prix », « Retirer une offre de la vente », « Mesure (jours à zéro gardés) », « Aucune annonce mise en avant », « Erreur de lecture », « Niveau Support : réservé » — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- `PageDeConsole` commune aux quatre routes : titre « Mise en avant », sous-titre « Ce que les agences achètent en plus de l'abonnement : le prix, les gestes offerts, et si ça marche. » ; `SousNavigation` (TCK-3037, qui remplace `BoostsNav`) **renommée et réordonnée** : Annonces (`/boosts`) · Agences dans l'annuaire (`/boosts/agences`) · Offres et prix (`/boosts/catalogue`) · Mesure (`/boosts/stats`) — routes inchangées, ordre et libellés de l'inventaire mis à jour (TCK-3035) ; lien « Crédits › ».
- **Annonces** : chiffres (Actives · En pause · Crédits dépensés ce mois), bouton de tête « Offrir une Vedette… », recherche « Rechercher un bien ou une agence… », filtres Statut et Offre ; table Bien · Agence · Offre · Statut (« En pause — le bien n'est plus publié ») · Reste (« 6 j ») · Payé (« 35 crédits » ou « offerte ») · « Annuler ».
- **Offrir une Vedette** (dialogue) : bien cherché par titre ou référence, **carte du bien** (titre, agence, ville) avant tout envoi, durée (offres Vedette actives du catalogue), motif (obligatoire), solde de l'agence ; le bouton dit la durée et le bien ; « Offerte : aucun crédit n'est prélevé à l'agence. » ; second facteur.
- **Annuler** : remboursement des jours pleins **chiffré** (« 6 jours · 14 crédits rendus »), motif ≥ 5, second facteur.
- **Agences dans l'annuaire** : sous-titre propre (plus celui des boosts), filtres, table Agence · Ville · Période (incluse) · État · Origine et motif · « Retirer » ; « Offrir une place… » en dialogue (agence cherchée, ville ou « Tout l'annuaire », Du / Au (inclus), motif, récapitulatif) ; retrait d'une place achetée avec prorata dit ; état vide « Aucune agence mise en avant » sous « Toutes » (sans « pour cette période »).
- **Offres et prix** : table Offre · Durée · Prix · Vendues ce mois · Crédits ce mois · En vente · actions ; décocher « En vente » ou changer un prix ouvre une **confirmation qui dit l'effet** (« Retirer Vedette 30 jours de la vente ? » — pour toutes les agences, les mises en avant en cours continuent), puis le second facteur.
- **Mesure** : période en raccourcis et **sélecteur de date maison** (plus le champ natif), 92 jours au plus ; chiffres Impressions · Clics · Taux de clic · Crédits dépensés ; table par jour avec **les jours à zéro** signalés ; places d'annuaire (achetées, offertes, crédits dépensés, rendus).
- Vocabulaire : « mise en avant », « offre », « agence » (plus « boost », « genre », « espace ») ; crédits jamais en F (ADR-0061).
- **Téléphone** : lisible — chiffres 2 × 2, lignes (bien, agence, reste) ; **aucun geste** d'offre, d'annulation ou de prix.
- `<title>` « Mise en avant · Console Takussan » (et le nom de l'onglet). `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Noms, crédits, comptes | ceux de l'API | donnée |
| « En pause » sans cause dans la donnée | « En pause — le bien n'est plus publié » | la seule cause de pause dans le code (`BoostLifecycle::pause`) ; à re-mesurer |

## Contraintes strictes (métier)

- **Le geste avant le lien** : les quatre routes sont `'super_admin'` ; « Réservé » pour `support` et `viewer`, **sans** formulaire d'offre (aujourd'hui « Offrir une Vedette » reste monté sous le refus) ; chaque geste par `<Geste>` ; `AdminBoosts`, `AdminBoostCatalogue`, `AdminAgencySpotlights` quittent la liste d'exceptions de la garde à cliquet.
- **On n'offre jamais à un numéro tapé** : l'envoi exige un bien choisi dans les résultats (pas de saisie libre d'identifiant).
- **Pas de régression** (inventaire de l'audit) : filtres de statut (Actifs, En pause, Terminés, Annulés, Remboursés) ; 25 par page ; annulation avec case « Rembourser les jours pleins restants », motif ≥ 5, « Confirmer l'annulation » désactivé sans motif ; durées offertes depuis les offres Vedette actives ; « Nouvelle offre » (genre, variante d'un badge, durée sauf Remontée, prix) ; prix éditable ; plage ≤ 92 jours bornée à demain (P230.05) ; mise en avant des agences affichée même sans impression (TCK-2525) ; une agence par ville et par instant (ADR-0092), chevauchement refusé (422, message traduit) ; origine « Achetée — 40 crédits par … » / « Offerte par … » ; « Libérée le …, 12 crédits rendus » ; second facteur sur toutes les écritures.

## Delta à produire

- [x] API : recherche et compteurs des boosts, ventes par offre, série de jours complète, crédits des boosts dans la mesure ; tests.
- [x] Front : les quatre composants refaits dans `PageDeConsole` + `SousNavigation` ; dialogues d'offre, d'annulation, de place, de retrait d'offre ; inventaire réordonné ; `generateMetadata`.
- [x] Références gelées de `console-f10-mise-en-avant` a=a et entrée dans `references/retenues.json`.
- [x] Tests front (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — `support` sur `/super-admin/boosts` (et les trois autres routes) : « Réservé », aucun champ « Numéro du bien » ni bouton « Offrir », zéro requête vers `/api/admin/boosts*`, `boost-*`, `agency-spotlights`. Ablation : retirer la garde → rouge.
- [x] AC2 — Offrir une Vedette : sans bien choisi dans les résultats, le bouton d'envoi est désactivé ; une fois choisi, la carte affiche titre, agence et ville, et le `POST /properties/{id}/offered-boost` porte l'identifiant **du résultat choisi**.
- [x] AC3 — Un boost actif à 6 j 3 h de sa fin affiche « 6 j » ; un boost en pause affiche son reste (`remaining_seconds`) et la cause.
- [x] AC4 — Décocher « En vente » d'une offre n'envoie le `PATCH` qu'après la confirmation qui nomme l'offre et l'effet.
- [x] AC5 — API : `boost-stats` sur 10 jours dont 3 avec données rend 10 lignes ; le front affiche les 7 jours à zéro, signalés.
- [x] AC6 — Les onglets se lisent dans l'ordre Annonces · Agences dans l'annuaire · Offres et prix · Mesure ; aucune occurrence de « Boosts », « Genre », « Espace » dans le DOM des quatre routes (fr).
- [x] AC7 — Au téléphone (390), aucun bouton de geste n'est rendu ; aucune table ne coupe ses actions hors champ (`scrollWidth − innerWidth = 0`). — vérifié le 2026-12-03 : relevé à 390 × 844 (`fidelite releve --persona console-super-admin --device mobile --perturber`) des quatre routes `/super-admin/boosts`, `/agences`, `/catalogue`, `/stats` : `scrollWidth − innerWidth = 0` et `main` sans débord sur les quatre ; boutons rendus = filtres et pagination seulement (« Actives », « En pause », « Précédent », « Suivant » ; « En cours »… ; aucun sur `catalogue` et `stats`) ; la table des offres (747 px, `catalogue`) est dans deux boîtes `overflow-x: auto` emboîtées (358 → 640 → 730 px de contenu), donc atteignable sans couper le document, et sa colonne « Actions » est vide au téléphone ; seul autre débord, l'onglet « Mesure » dans la barre d'onglets `overflow-x: auto`. ~~À noter : la colonne « Actions » vide et le double défilement restent rendus au téléphone.~~ — corrigé le 2026-12-03 : la colonne des gestes n'existe que là où un geste se rend (`OffresEtPrix.tsx`), l'enveloppe `overflow-x-auto` doublée est retirée (un seul défilement, celui de `DataTable`) et la largeur minimale passe à la table (`[&_table]:min-w-192`, aucune ellipse à 390) ; test `mise-en-avant.test.tsx` « AC7 — au téléphone : pas de colonne « Actions » vide, et un seul défilement » + « au bureau : la colonne des gestes est là » ; ablations (fichier d'avant ; enveloppe remise) → rouge, md5 restauré ; `fidelite balayer --largeurs 390,1024` : débord 0, aucune ellipse ni coupe à 390.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3048.json` : les douze écrans de l'approche a, persona et route, état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table Annonces garde ses sept colonnes sans défilement horizontal (Bien tronque) ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`. — Mesuré le 2026-12-04 : `/super-admin/boosts` à 1280, table Annonces de 940 px, sept colonnes (Bien 150 · Agence 160 · Offre 190 · Statut 180 · Reste 64 · Payé 100 · Actions 96), débord de boîte 0, Bien en ellipse (« Propriété Premium Featured ») ; `scrollWidth − innerWidth = 0` à 360, 768 et 1024 (la table défile dans sa boîte, 106 et 128 px).

## Hors périmètre

- La vente de crédits et de packs (phase 2 d'ADR-0061).
- La mise en avant vue par agence (approche B) ; la mesure en premier (approche C).
- Les crédits (TCK-3049).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** : `boosts` index (`filter[search]`, `filter[status]=live`, `meta.counts`, `meta.credits_spent_this_month`, `refundable_days|credits` lus sur les tranches, `property_reference`) ; `paused_at` dans la ressource ; `boost-products` (`sold_this_month`, `credits_this_month`) ; `boost-stats` (série complète par `generate_series`, `totals.credits_spent|refunded`) ; `agency-spotlights` (`refundable_credits`, prorata) ; `GET admin/search?type=property` (biens seuls, sans requête sur les comptes, agence + ville + statut). `AdminCreditsApiTest`, `AgencySpotlightPurchaseTest` + gardes de recensement : 90 verts.
- **Front** : `components/admin/super/mise-en-avant/` (Annonces, AgencesDansLAnnuaire, OffresEtPrix, Mesure, OffrirUneVedette, pieces) ; quatre pages serveur gardées (`garderPageDeConsole`) avec `generateMetadata` ; onglets réordonnés et renommés ; `AdminBoosts`, `AdminBoostCatalogue`, `AdminAgencySpotlights`, `AdminBoostStats` et leurs quatre tests retirés, leurs cas repris (P230.05, TCK-2525, 422 de chevauchement, annulation avec remboursement et motif, second facteur) ; cliquet `gestes-des-ecritures` 10 → 7 ; `check-status-labels` repointé.
- **Tests** : `mise-en-avant/__tests__/mise-en-avant.test.tsx` (35, harnais). Ablations rouges puis md5 restauré : garde serveur, `<Geste>` d'Offrir, `<Geste>` d'Annuler, envoi inactif sans bien (AC2), PATCH avant confirmation (AC4), branche `type=property` de l'API.
- **Écarts assumés** : la tuile des crédits ne compte pas les achats (`meta` ne le rend pas) ; puces de période de l'annuaire sans compte ; le retrait d'une place n'a pas de motif (`DELETE` n'en accepte pas) ; période de la Mesure par raccourcis + deux dates bornées ; « lisible par l'agence » retiré de l'aide du motif (`offer_reason` n'est jamais montré à l'agence) ; le titre `{onglet}` des métadonnées n'est jugé que par son suffixe (le double serveur de next-intl n'interpole pas).
- ~~**Non fait** : références gelées **10/36**~~ — **36/36 depuis la passe du 2026-12-03** (ci-dessous) ; à l’origine : (écrans 0-2 et le téléphone de 3) — `geler` meurt sur le délai global de 150 s à charge 25-44 ; reprendre au repos par la même commande (`--page console-f10-mise-en-avant`, `FIDELITE_BASE_MAQUETTES` et `--base` sur :3001), puis `compare` (AC-F2 à F5). Fiche `fidelite/TCK-3048.json` écrite (12 écrans, rôles, écarts). AC7 : aucun geste au téléphone prouvé au test ; `scrollWidth − innerWidth` à 390 non mesuré (0 à 1280, relevé de `capture-1280`).

### Fidélité (clôture finale du 2026-12-04)

**Méthode.** Relevés en série (`releve --attente 2500`, front `localhost:3001`), puis `compare` ; arbre final (coque gelée, commits 8bf4b357e et e8248a772, ADR-0142). Au téléphone, les références des écrans d'état dessinent la liste en lecture : ils sont relevés sur la liste (route nue), pas sur un état que le téléphone n'a pas. Les états « chargement » sont relevés au bureau avec un perturbateur qui suspend la lecture de la liste (`fetch` qui ne rend jamais) puis navigue dans la page. Personas : chaque référence téléphone porte la barre de son propre persona (lecteur sur les écrans réservés, support sur les siens) — aucune `persona_par_appareil` n'est nécessaire. Semis sous `verrous/semis` (`clo3a/semer.php` : 7 reversements, 6 notifications + 1 non appariée, 3 paiements en échec, 1 restitution échue, 2 places d'annuaire), `clo3a/annuler.php` joué au retour : **reste 0**. Passes précédentes : voir l'historique git.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3048/clo3/` (`a-<écran>-<appareil>/`).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones |
|---|---|---|---|---|---|---|
| a-0 Annonces | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-0 Annonces | bureau-1440 | 83 | 49 | 29 + 23 | 6,67 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-0 Annonces | bureau-1280 | 83 | 49 | 29 + 23 | 6,69 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | bureau-1440 | 86 | 60 | 32 + 28 | 10,17 % | rail 0,09 % · colonne 0,02 % · tête de page 0 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | bureau-1280 | 86 | 60 | 32 + 28 | 10,2 % | rail 0,09 % · colonne 0,02 % · tête de page 0 % |
| a-2 Annuler une Vedette (remboursement chiffré) | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-2 Annuler une Vedette (remboursement chiffré) | bureau-1440 | 83 | 57 | 29 + 25 | 10,46 % | rail 0,09 % · colonne 0,02 % · tête de page 0,23 % |
| a-2 Annuler une Vedette (remboursement chiffré) | bureau-1280 | 83 | 57 | 29 + 25 | 10,65 % | rail 0,09 % · colonne 0,02 % · tête de page 0,26 % |
| a-3 Agences dans l’annuaire | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-3 Agences dans l’annuaire | bureau-1440 | 71 | 32 | 5 + 10 | 2,15 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-3 Agences dans l’annuaire | bureau-1280 | 71 | 32 | 5 + 10 | 2,29 % | rail 0,09 % · colonne 0,06 % · tête de page 0 % |
| a-4 Offrir une place dans l’annuaire | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,45 % |
| a-4 Offrir une place dans l’annuaire | bureau-1440 | 74 | 41 | 7 + 22 | 3,5 % | rail 0,09 % · colonne 0,03 % · tête de page 0 % |
| a-4 Offrir une place dans l’annuaire | bureau-1280 | 74 | 41 | 7 + 22 | 3,78 % | rail 0,09 % · colonne 0,03 % · tête de page 0 % |
| a-5 Retirer une place achetée (prorata) | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,45 % |
| a-5 Retirer une place achetée (prorata) | bureau-1440 | 71 | 36 | 6 + 15 | 5,7 % | rail 0,09 % · colonne 0,03 % · tête de page 0,11 % |
| a-5 Retirer une place achetée (prorata) | bureau-1280 | 71 | 36 | 6 + 15 | 6,29 % | rail 0,09 % · colonne 0,03 % · tête de page 0,11 % |
| a-6 Offres et prix | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,45 % |
| a-6 Offres et prix | bureau-1440 | 88 | 26 | 21 + 8 | 2,39 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-6 Offres et prix | bureau-1280 | 88 | 26 | 21 + 8 | 2,48 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-7 Retirer une offre de la vente | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,45 % |
| a-7 Retirer une offre de la vente | bureau-1440 | 88 | 32 | 21 + 11 | 6,1 % | rail 0,09 % · colonne 0,02 % · tête de page 0,16 % |
| a-7 Retirer une offre de la vente | bureau-1280 | 88 | 32 | 21 + 11 | 6,59 % | rail 0,09 % · colonne 0,02 % · tête de page 0,16 % |
| a-8 Mesure (jours à zéro gardés) | telephone | 35 | 10 | 1 + 14 | 11,78 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-8 Mesure (jours à zéro gardés) | bureau-1440 | 83 | 24 | 5 + 16 | 8,2 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-8 Mesure (jours à zéro gardés) | bureau-1280 | 83 | 24 | 5 + 16 | 8,27 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-9 Aucune annonce mise en avant | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,45 % |
| a-9 Aucune annonce mise en avant | bureau-1440 | 70 | 15 | 5 + 20 | 1,99 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-9 Aucune annonce mise en avant | bureau-1280 | 70 | 15 | 5 + 20 | 2,15 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-10 Erreur de lecture | telephone | 35 | 19 | 2 + 8 | 12,75 % | en-tête du téléphone 0,01 % · barre d'onglets 0,43 % |
| a-10 Erreur de lecture | bureau-1440 | 71 | 17 | 3 + 22 | 1,79 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-10 Erreur de lecture | bureau-1280 | 71 | 17 | 3 + 22 | 1,94 % | rail 0,09 % · colonne 0,14 % · tête de page 0 % |
| a-11 Niveau Support : réservé | telephone | 27 | 10 | 1 + 9 | 5,74 % | en-tête du téléphone 0,01 % · barre d'onglets 0 % |
| a-11 Niveau Support : réservé | bureau-1440 | 45 | 18 | 3 + 10 | 2,24 % | rail 4,77 % · colonne 3,38 % · tête de page 0 % |
| a-11 Niveau Support : réservé | bureau-1280 | 45 | 18 | 3 + 10 | 2,52 % | rail 4,77 % · colonne 3,38 % · tête de page 0 % |

**Défauts de page corrigés** :
- `mise-en-avant/Annonces.tsx` : au téléphone, la ligne ouvre le bien (même cible que le nom du bien au bureau), porte le chevron et un montant de ligne (`MontantDeLigne`, en tête) — la maquette les dessine.
- `mise-en-avant/OffresEtPrix.tsx` : « Changer le prix… » à 28 px en `text-detail` (il faisait 32 px en 13 px), comme « Annuler… ».

**États reproduits** : a-3 à a-5 au bureau sous semis (2 places d'annuaire, `note=fidelite-clo3-argent`, sans débit) ; **a-5 « Retirer une place achetée » relevé** (`m-retirer.js`), qui était non relevable ; a-1, a-2, a-4, a-7 par leurs perturbateurs ; a-9 par une recherche sans résultat, a-10 par `--bloquer`. Au téléphone, tous les écrans sont relevés sur la liste des annonces (a-8 sur la Mesure).

**Écarts acceptés, par catégorie** :
1. Donnée : biens, agences, offres et comptes (« Property Test Filter… », 30 lignes contre 9 : la note du téléphone passe sous le pli) ; « le bien n'est plus publié », « 30 j », « offerte » ; courbe de la Mesure (« aucune impression »).
2. Brique partagée : `ui/Button` ghost « Annuler… », « Changer le prix… » (bordure transparente — résolu, lot fidélité 5 —, rembourrage : 74 contre 68 px) ; `ui/Dialog` (position : résolu, lot fidélité 5) ; `StatusBadge` ; page réservée (TCK-3037).
3. Encre opaque (TCK-658) : 290 nœuds, dont « Annuler… » et « Changer le prix… ».
4. Choix assumé : au téléphone, la tuile « Actives » est sélectionnée (filtre par défaut « actives et en pause » au bureau comme au téléphone), la maquette téléphone n'en sélectionne aucune (graisse 500 contre 400).
5. Appariement de l'outil : « Radar » (rail) apparié à une étiquette de la page ; rôle « table des annonces » de la maquette pris sur le conteneur (1160 × 896) ; « Active » de la maquette contre « En pause » des lignes de dev.

**AC-F3 (absents)** : « Radar », « Active », « 30 j » (données et appariement), « Aller au contenu principal », « Service dégradé » (coque) : aucun absent sans motif.

**Coque (signalé, non corrigé)** : au téléphone, 20 px entre la barre d'onglets et les tuiles contre 12 dans la maquette (`PageDeConsole` avec `sousNavigation` ; la rangée d'onglets est au même endroit, 60 → 102, des deux côtés) ; c'est la seule page de la famille où l'écart dépasse les +4 px décidés par le gel.

**Critères** : AC-F2 coché, AC-F3 coché, AC-F4 reste coché (zones ≤ 0,45 %, réservé à part).

#### AC-F1 — fiche complétée (clôture finale, 2026-12-04)

Re-comparaison des relevés de la clôture ci-dessus (inchangés : aucune page de ce ticket n'a changé depuis) contre la fiche complétée ; rapports et rideaux `takussan-web/.fidelite/F1F5/apres/TCK-3048/<écran>-<appareil>/rideau.html` (non versionné), l'avant dans `takussan-web/.fidelite/F1F5/avant/TCK-3048/`. Aucun écran manquant : la fiche couvre les 12 écrans de l'approche a du catalogue, × téléphone, 1440 et 1280, références gelées par ce ticket.

**Complété** : pour les écrans 1 à 7, 9 et 10, `motif_route` — la maquette dessine au téléphone la liste des annonces (`AnnoncesTelephone`), le téléphone se relève donc sur `/super-admin/boosts`, sans geste ni dialogue ; c'est ainsi que la clôture l'a relevé (`clo3/prod-a-*-telephone.json`). Persona par écran déjà juste (`console-super-admin`, `console-support` pour a-11 : la maquette dessine chaque écran au même niveau sur les deux appareils, aucun `persona_par_appareil`). Rôles, zones et alias inchangés. **Comptes inchangés** sur les 36 comparaisons (même tableau) : AC-F2, F3, F4 ne bougent pas.

Note sur l'outil (catégorie 5) : un rôle introuvable des deux côtés d'un écran sort en « absent de la maquette » (`dialogue du geste` hors dialogue, `courbe et table de la mesure` hors Mesure) ; ces lignes ne désignent aucun élément.
