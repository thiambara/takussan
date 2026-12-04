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

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3048.json` : les douze écrans de l'approche a, persona et route, état reproduit, rôles des composants, zones identiques, alias ; références **gelées par ce ticket**.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, la table Annonces garde ses sept colonnes sans défilement horizontal (Bien tronque) ; à 360, 1024 et 768, `scrollWidth − innerWidth = 0`.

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

### Fidélité (passe du 2026-12-03)

Relevé `releve` puis `compare` de chaque écran de la fiche, à 390 × 844, 1440 × 900 et 1280 × 900. Le balayage final a tourné en série (`--attente 2500`), après la dernière correction.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Annonces | telephone | 14 | 15 | 9 + 10 | 13.78 % |
| a-0 Annonces | bureau-1440 | 43 | 54 | 27 + 26 | 8.94 % |
| a-0 Annonces | bureau-1280 | 43 | 54 | 27 + 26 | 9.1 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | telephone | 14 | 15 | 9 + 10 | 13.78 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | bureau-1440 | 46 | 64 | 31 + 34 | 74.75 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | bureau-1280 | 46 | 64 | 31 + 34 | 72.46 % |
| a-2 Annuler une Vedette (remboursement chiffré) | telephone | 14 | 15 | 9 + 10 | 13.78 % |
| a-2 Annuler une Vedette (remboursement chiffré) | bureau-1440 | 43 | 62 | 27 + 29 | 80.94 % |
| a-2 Annuler une Vedette (remboursement chiffré) | bureau-1280 | 43 | 62 | 27 + 29 | 79.36 % |
| a-3 Agences dans l’annuaire | telephone | 14 | 10 | 14 + 22 | 10.36 % |
| a-3 Agences dans l’annuaire | bureau-1440 | 40 | 15 | 16 + 13 | 2.2 % |
| a-3 Agences dans l’annuaire | bureau-1280 | 40 | 15 | 16 + 13 | 2.3 % |
| a-4 Offrir une place dans l’annuaire | telephone | 14 | 10 | 14 + 22 | 10.36 % |
| a-4 Offrir une place dans l’annuaire | bureau-1440 | 45 | 23 | 17 + 25 | 78.2 % |
| a-4 Offrir une place dans l’annuaire | bureau-1280 | 45 | 23 | 17 + 25 | 75.54 % |
| a-5 Retirer une place achetée (prorata) | telephone | 14 | 10 | 14 + 22 | 10.36 % |
| a-5 Retirer une place achetée (prorata) | bureau-1440 | — | — | — | non relevé : bureau : la base de dev n'a aucune place d'annuaire en cours, donc aucun bouton « Retirer » à ouvrir |
| a-5 Retirer une place achetée (prorata) | bureau-1280 | — | — | — | non relevé : bureau : la base de dev n'a aucune place d'annuaire en cours, donc aucun bouton « Retirer » à ouvrir |
| a-6 Offres et prix | telephone | 14 | 10 | 14 + 22 | 10.37 % |
| a-6 Offres et prix | bureau-1440 | 40 | 39 | 19 + 10 | 3.25 % |
| a-6 Offres et prix | bureau-1280 | 40 | 39 | 19 + 10 | 3.42 % |
| a-7 Retirer une offre de la vente | telephone | 14 | 10 | 14 + 22 | 10.37 % |
| a-7 Retirer une offre de la vente | bureau-1440 | 40 | 45 | 19 + 14 | 89.41 % |
| a-7 Retirer une offre de la vente | bureau-1280 | 40 | 45 | 19 + 14 | 88.17 % |
| a-8 Mesure (jours à zéro gardés) | telephone | 14 | 14 | 0 + 14 | 14.7 % |
| a-8 Mesure (jours à zéro gardés) | bureau-1440 | 41 | 31 | 3 + 16 | 9.31 % |
| a-8 Mesure (jours à zéro gardés) | bureau-1280 | 41 | 31 | 3 + 16 | 9.42 % |
| a-9 Aucune annonce mise en avant | telephone | 14 | 12 | 12 + 11 | 10.23 % |
| a-9 Aucune annonce mise en avant | bureau-1440 | 40 | 10 | 3 + 21 | 2.14 % |
| a-9 Aucune annonce mise en avant | bureau-1280 | 40 | 10 | 3 + 21 | 2.29 % |
| a-10 Erreur de lecture | telephone | 14 | 12 | 12 + 14 | 9.6 % |
| a-10 Erreur de lecture | bureau-1440 | 41 | 10 | 2 + 23 | 1.43 % |
| a-10 Erreur de lecture | bureau-1280 | 41 | 10 | 2 + 23 | 1.54 % |
| a-11 Niveau Support : réservé | telephone | 16 | 4 | 1 + 9 | 3.23 % |
| a-11 Niveau Support : réservé | bureau-1440 | 21 | 12 | 3 + 11 | 2.24 % |
| a-11 Niveau Support : réservé | bureau-1280 | 21 | 12 | 3 + 11 | 2.52 % |

**Références** : les 26 références manquantes de l'approche a ont été gelées sous verrou avant le premier relevé (`references/console-f10-mise-en-avant/`, `gel.json`, `JOURNAL.md` régénéré).

**Corrections de cette passe** (jetons seulement) :

- Petit texte à 12 px : `text-[0.75rem]` au lieu de `text-xs`.
- Tuiles chiffrées à interligne 1,5.
- Corps de table à `text-ui`, avec `pl-4` et `pr-4` aux bords.
- Colonnes Agence, Offre et Statut à 160, 190 et 180 px, comme la maquette.
- Chevron retiré des lignes d'annonces du téléphone : elles ne mènent nulle part, et un chevron y promettrait un geste absent (écart accepté).

**Écarts propres à l'écran :**

- **a-1, a-2, a-4, a-5 et a-7, bureau** : 70 à 81 % dans la zone. Ce sont le voile et la position du `ui/Dialog` (écart de brique).
- **« Annuler… »** : 13 px contre 12 px, `ui/Button` de taille `sm` (écart de brique).
- **Détail « voir Offres et prix »** : c'est un lien (`text-primary`) dans le produit et un texte atténué dans la maquette. Le lien est gardé, car il mène vraiment au catalogue (écart accepté).
- **Rôle « table des annonces »** : il désigne l'enveloppe de `DataTable` (écart de brique).
- **Pastilles d'état** : `console/StatusBadge` mesure 10,8 px, contre 12 px dans la maquette (écart de brique).
- **Mesure** : la courbe est portée à 160 px (`h-[10rem]`) au lieu de 144 px (`h-40`, qui suit la densité ×0,9).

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

**Critères AC-F après la passe** : AC-F2 et AC-F3 restent ouverts (écarts de brique). AC-F4 reste ouvert : dialogues à 70–81 %. AC-F5 reste ouvert : a-5 n'est pas relevé au bureau.

Rapports, côte-à-côte et rideaux : `takussan-web/.fidelite/TCK-3048/` (`a-<écran>-<appareil>/rideau.html`).

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 52 conformes · 45 écarts · 8,01 % (avant : 43 · 54 · 8,94 %) ; a-0 téléphone 14 conformes · 15 écarts · 12,75 % (avant : 14 · 15 · 13,78 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés sur l'arbre courant, fiche étendant `TCK-3036.json` (coque), rapports : `takussan-web/.fidelite/TCK-3048/clo/`.

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels | Zones (rail · colonne · tête / en-tête · onglets) |
|---|---|---|---|---|---|---|
| a-0 Annonces | telephone | 31 | 14 | 11 + 9 | 13.91 % | 0.01 % · 0.43 % |
| a-0 Annonces | bureau-1440 | 82 | 50 | 29 + 23 | 7.13 % | 0.09 % · 0.14 % · 0 % |
| a-0 Annonces | bureau-1280 | 82 | 50 | 29 + 23 | 7.22 % | 0.09 % · 0.14 % · 0 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | telephone | 31 | 14 | 11 + 9 | 13.91 % | 0.01 % · 0.43 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | bureau-1440 | 85 | 62 | 31 + 28 | 75.34 % | 98 % · 98.66 % · 73.05 % |
| a-1 Offrir une Vedette (bien cherché, carte du bien) | bureau-1280 | 85 | 62 | 31 + 28 | 72.91 % | 98 % · 98.66 % · 68.71 % |
| a-2 Annuler une Vedette (remboursement chiffré) | telephone | 31 | 14 | 11 + 9 | 13.91 % | 0.01 % · 0.43 % |
| a-2 Annuler une Vedette (remboursement chiffré) | bureau-1440 | 82 | 58 | 29 + 24 | 81.02 % | 98 % · 98.66 % · 74.39 % |
| a-2 Annuler une Vedette (remboursement chiffré) | bureau-1280 | 82 | 58 | 29 + 24 | 79.5 % | 98 % · 98.66 % · 70.08 % |
| a-3 Agences dans l’annuaire | telephone | 30 | 10 | 16 + 21 | 9.67 % | 0.01 % · 0.43 % |
| a-3 Agences dans l’annuaire | bureau-1440 | 70 | 20 | 18 + 13 | 1.91 % | 0.09 % · 0.14 % · 0 % |
| a-3 Agences dans l’annuaire | bureau-1280 | 70 | 20 | 18 + 13 | 1.97 % | 0.09 % · 0.14 % · 0 % |
| a-4 Offrir une place dans l’annuaire | telephone | 30 | 10 | 16 + 21 | 9.67 % | 0.01 % · 0.43 % |
| a-4 Offrir une place dans l’annuaire | bureau-1440 | 75 | 28 | 19 + 24 | 78.21 % | 98 % · 98.66 % · 73.05 % |
| a-4 Offrir une place dans l’annuaire | bureau-1280 | 75 | 28 | 19 + 24 | 75.55 % | 98 % · 98.66 % · 68.71 % |
| a-5 Retirer une place achetée (prorata) | telephone | 30 | 10 | 16 + 21 | 9.67 % | 0.01 % · 0.43 % |
| a-5 Retirer une place achetée (prorata) | bureau-1440 | — | — | — | — | non relevé : aucune place d'annuaire ACHETÉE en base de dev (seules des places offertes) : le geste « Retirer » n'a pas de cible ; semer un achat écrirait un débit de crédits réel |
| a-5 Retirer une place achetée (prorata) | bureau-1280 | — | — | — | — | non relevé : idem bureau-1440 |
| a-6 Offres et prix | telephone | 30 | 10 | 16 + 25 | 9.53 % | 0.01 % · 0.43 % |
| a-6 Offres et prix | bureau-1440 | 75 | 39 | 21 + 8 | 3 % | 0.09 % · 0.14 % · 0 % |
| a-6 Offres et prix | bureau-1280 | 75 | 39 | 21 + 8 | 3.17 % | 0.09 % · 0.14 % · 0 % |
| a-7 Retirer une offre de la vente | telephone | 30 | 10 | 16 + 25 | 9.53 % | 0.01 % · 0.43 % |
| a-7 Retirer une offre de la vente | bureau-1440 | 75 | 45 | 21 + 11 | 89.36 % | 98 % · 98.66 % · 74.32 % |
| a-7 Retirer une offre de la vente | bureau-1280 | 75 | 45 | 21 + 11 | 88.11 % | 98 % · 98.66 % · 69.98 % |
| a-8 Mesure (jours à zéro gardés) | telephone | 31 | 14 | 1 + 14 | 13.47 % | 0.01 % · 0.43 % |
| a-8 Mesure (jours à zéro gardés) | bureau-1440 | 81 | 26 | 5 + 16 | 8.24 % | 0.09 % · 0.14 % · 0 % |
| a-8 Mesure (jours à zéro gardés) | bureau-1280 | 81 | 26 | 5 + 16 | 8.31 % | 0.09 % · 0.14 % · 0 % |
| a-9 Aucune annonce mise en avant | telephone | 31 | 11 | 14 + 10 | 9.12 % | 0.01 % · 0.43 % |
| a-9 Aucune annonce mise en avant | bureau-1440 | 69 | 16 | 5 + 20 | 2 % | 0.09 % · 0.14 % · 0 % |
| a-9 Aucune annonce mise en avant | bureau-1280 | 69 | 16 | 5 + 20 | 2.16 % | 0.09 % · 0.14 % · 0 % |
| a-10 Erreur de lecture | telephone | 31 | 11 | 14 + 13 | 8.55 % | 0.01 % · 0.43 % |
| a-10 Erreur de lecture | bureau-1440 | 70 | 16 | 4 + 22 | 1.38 % | 0.09 % · 0.14 % · 0 % |
| a-10 Erreur de lecture | bureau-1280 | 70 | 16 | 4 + 22 | 1.49 % | 0.09 % · 0.14 % · 0 % |
| a-11 Niveau Support : réservé | telephone | 31 | 6 | 1 + 9 | 3.23 % | 0.01 % · 0 % |
| a-11 Niveau Support : réservé | bureau-1440 | 45 | 18 | 3 + 10 | 2.24 % | 4.77 % · 3.38 % · 0 % |
| a-11 Niveau Support : réservé | bureau-1280 | 45 | 18 | 3 + 10 | 2.52 % | 4.77 % · 3.38 % · 0 % |

**Défauts de page corrigés (clôture)** :
- `mise-en-avant/pieces.tsx` : au téléphone, sous-titre et actions retirés. Sans eux, l'en-tête sort du flux, comme dans la maquette.
- `mise-en-avant/Annonces.tsx` :
  - le bouton « Annuler… » de chaque ligne fait 28 px de haut en `text-detail` (il faisait 32 px en 13 px) ;
  - les libellés « Statut : » et « Offre : » des filtres sont en graisse normale (500 avant). Effet : a-0 bureau de 8,01 % à 7,13 %.
- État semé par le relevé : a-1 est relevé dialogue rempli (bien cherché, carte choisie, 15 jours, motif). Le perturbateur est `clo10/pert/m-offrir-plein.js`.

**Écarts acceptés, par catégorie** :
1. Donnée :
   - les annonces et biens (« Property Test Filter… » contre « Villa F4 Saly… ») ;
   - les comptes des tuiles (« 90 achats ») ;
   - la courbe de la Mesure.
2. Brique partagée :
   - `ui/Dialog` : le voile du produit n'est pas celui de la maquette, d'où les zones rail, colonne et tête de 69 à 98 % sur les quatre écrans à dialogue (a-1, a-2, a-4, a-7) ;
   - `ui/Button` : rembourrage 10,8 contre 12,6 ;
   - le réservé (rail 4,77 %, colonne 3,38 %) est accepté par TCK-3037.
3. Encre opaque : « En pause » et « Annuler… » sont à `rgba(31,24,17,0.75)` contre `rgb(76,70,65)`, encre de `StatusBadge` et de `ui/Button` ghost (brique, signalé).
4. Choix assumé : aucun neuf.
5. Appariement : « Radar » (le rail) est apparié à une étiquette de la page (x 14 contre 308). Le rôle « table des annonces » de la maquette mesure 1160 × 896 à y 4 : il prend le conteneur de page. Sur a-3, « En cours » et « À venir » sont appariés à des cellules de table, alors que les puces mesurent la même chose des deux côtés (76,6 × 30, fond blanc).

**Coque (signalé)** : le `py-6` du `main` au téléphone.

**Non relevé, motif écrit** : a-5 au bureau. Aucune place d'annuaire achetée en base de dev, et la semer débiterait des crédits.

**Verdict** :
- AC-F5 est coché.
- AC-F4 reste ouvert : écrans à dialogue (voile `ui/Dialog`).
- AC-F2 et AC-F3 restent ouverts : écarts de brique (voile, encre de `StatusBadge`). Au téléphone, a-0 est à 13,91 % : la liste de la maquette est plus dense et les données diffèrent.

#### Coque et briques (clôture du 2026-12-04, ADR-0142 amendement)

Voile de `ui/Dialog` en jetons ; `StatusBadge` prend sous la console les tons des pastilles de la maquette (`warning/12` encre `warning` 5,03:1, `success/12`, `primary/12`, aplat `foreground/7`, ronde, sans marge verticale) ; `main` du téléphone en `py-4`. Re-relevés : a-1 · 1440 (offrir) **rail 98 → 0,09 %, colonne 98,66 → 0,02 %, tête 73,05 → 0 %**, total 75,34 → 10,18 % ; a-0 · 1440 7,13 → 6,7 % ; a-0 téléphone 13,91 → 13,49 % (barre d'onglets 0,43 %, le reste : liste plus dense et données). L'encre du neutre « En pause » reste `encre-douce` opaque : choix TCK-658, pas un écart. AC-F4 : motif voile levé, coché pour a-1 ; a-2, a-4, a-7 à re-relever.
Rapports : `takussan-web/.fidelite/TCK-3048/coque2/`.

**Après la passe des briques (2026-12-04)** — écran 0 re-relevé et comparé à la clôture : a-0 · bureau-1440 : 50 → 48 écarts, 7,13 → 6,66 % ; a-0 · telephone : 14 → 10 écarts, 13,91 → 12,63 % (trait des icônes, rayons et marges de `Button` ; au téléphone, la rangée d'onglets est désormais à x 16, 358 px, 34 px de haut, « Agences dans l'annuaire » à x 106 comme la maquette). **Tous les écrans re-relevés** sur les trois appareils (rapports `takussan-web/.fidelite/BRIQUES2/re/TCK-3048/`) : **les quatre écrans à dialogue passent de 98 / 98,66 / 70-74 % à rail 0,09 %, colonne 0,02 %, tête 0 à 0,26 %** (a-1 0, a-2 0,23 / 0,26, a-4 0, a-7 0,16, à 1440 / 1280) ; toutes les autres zones sont ≤ 0,43 %, sauf a-11 (réservé, 4,77 / 3,38 %), écart accepté par la décision écrite dans TCK-3037 ; a-5 au bureau reste non relevable (aucune place achetée). **AC-F4 coché.** AC-F2 et AC-F3 restent ouverts (écarts de page et données). Restent de brique, non traités : `DropdownMenu` et panneau droit (non touchés : aucun relevé `/app` ne les ouvre), `ui/Dialog` (position du dialogue, catégorie 2, cf. TCK-3044 a-5).

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f10-mise-en-avant a-0) rail 0,09 %, colonne 0,14 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f10-mise-en-avant a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3048-*`.
