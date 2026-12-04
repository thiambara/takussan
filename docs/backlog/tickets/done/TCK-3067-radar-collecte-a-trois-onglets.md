---
id: TCK-3067
title: "Radar · Collecte au pixel : trois onglets (Sites · Cibles · Révisions de l'IA), tête d'état du mécanisme, sites en lignes dépliables, synthèse des 7 jours, « Lancer un passage » sur un site allumé, entonnoir par cible"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3064, TCK-3065]
blocks: []
spec_refs:
  features:
    - "docs/features.md#212-radar--acquisition-dannonces"
tags: [front, console, super-admin, radar, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le `super_admin` règle **un seul mécanisme sur une seule page** — quels sites sont lus, ce que la collecte cherche, ce que l'IA a changé — et voit d'un coup d'œil **si la collecte tourne et ce qu'elle rapporte** ; le `support` lit d'un coup ce qui est cherché et où ([audit 12](../../../qa/audit-ux-2026-11/12-console-radar.md), chantier **E**, décision **2a** ; ADR-0142 § 4 amendé).

## Contrat de données

**Lit** : `GET crawl/sources` (avec `last_run`, `new_last_7_days`, `active_targets_reading`), `GET crawl/summary?days=7`, `GET crawl/runs` (TCK-3064) ; `GET demand`, `GET targets` (avec `funnel`), `GET targets/{id}`, `GET targets/{id}/listings`, `GET targets/revisions`. **Produit** (inchangé, `platform.radar.publish`) : `PATCH crawl/sources/{site}`, `POST crawl/sources/{site}/run`, `PATCH demand`, `POST demand/refresh`, `POST/PATCH/DELETE targets`, `POST targets/revisions/{revision}/revert`.

**Ce qui nourrit quoi** : tête d'état — sites allumés / total de `crawl/sources` (`enabled`), cibles et cibles actives par `GET targets?filter[status]=active&per_page=1` (`total`) et le total sans filtre, état de la demande par `GET demand` ; colonne « Sites » d'une cible — son critère `sites` (`criteria.sites`, vide = tous) croisé avec les sites **allumés** de `crawl/sources`, la même règle que `active_targets_reading` (TCK-3064) lue de l'autre côté.

**Routes** : les adresses restent (`/super-admin/radar/collecte`, `/radar/targets`, `/radar/targets/[id]`, `/radar/targets/revisions`) et deviennent les trois onglets de `SousNavigation` (TCK-3037), déjà rangés sous « Collecte » par l'inventaire (TCK-3035) ; la fiche d'une cible allume « Collecte » et l'onglet « Cibles ».

**Gestes** : page sous `platform.radar.operate` ; tout réglage, « Allumer » / « Éteindre », « Lancer un passage », « Nouvelle cible », gestes de la fiche d'une cible, gestes de la demande et « Défaire » sous `<Geste geste="platform.radar.publish">` (ce qui ne déclare aucun geste aujourd'hui, `PanneauCible.tsx` compris, passe par `usePeutAgir`).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f12-collecte&a=a`, écrans « Sites (super-admin), Expat-Dakar déplié », « Sites (support, lecture) », « Cibles (super-admin) », « Fiche d'une cible », « Panneau « Nouvelle cible » », « Révisions de l'IA », « Site ciblé sans cible active (CoinAfrique) », « Cibles : la demande dépliée (super-admin) », « Téléphone (lisible) » ; fichiers `…/pages/console/f12-collecte.tsx`, `f12-donnees.ts`, `f12-pieces.tsx` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- **Tête d'état commune** aux trois onglets : « 1 site allumé sur 2 · 3 cibles dont 2 actives · demande éteinte ».
- **Sites** : synthèse des 7 derniers jours (passages, cartes lues, neuves, publiées depuis les neuves) ; une ligne par site (état, « au nom de … », portée, fréquence, dernier passage et son issue, neuves sur 7 jours) qui **se déplie sur ses réglages au `super_admin`** ; « Allumer » seul bouton plein ; **« Lancer un passage » dans le menu du site, seulement sur un site allumé**, libellé « en votre nom, sur le budget d'IA » ; avertissement « Portée ciblée sans cible active : ce site n'apportera aucune annonce neuve · Poser une cible » quand `active_targets_reading = 0` ; table des passages avec « Nouvelles : 6 › » vers `/super-admin/radar?stage=all&run=<id>` (TCK-3065) et une aide sur « Cartes », « Instantanés », « Hors cible ».
- **Cibles** : la demande **repliée en une ligne** (« Cibles tirées de la demande : éteinte · dernier passage … · Historique ») qui se déplie, au `super_admin`, sur son détail et ses gestes ; table avec **entonnoir** Trouvées · Relues · Contactées · Publiées et colonne « Sites » ; origine « Posée par l'équipe » / « Tirée de la demande » (jamais « Opérateur ») ; « Nouvelle cible » au `super_admin`.
- **Révisions de l'IA** : la page d'aujourd'hui dans l'onglet.
- **`support`** : le sous-titre de la page **reste** (« Les sites lus d'office, et chacun de leurs passages. »), la phrase de lecture seule vient **à côté** ; aucun dépli de réglage.
- Textes `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Sites, chiffres de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **ADR-0080 et ADR-0087 inchangés** : allumer fait de l'opérateur celui au nom duquel l'IA est appelée, et l'écran le dit **avant** le geste ; « Allumée sans opérateur : aucun passage ne part… » gardé.
- **Tranché à la rédaction** : « Lancer un passage » n'est plus **offert** sur un site éteint (le front) ; l'API n'est pas modifiée (`RadarCrawlScheduler::startManually` accepte encore un site éteint : un essai avant allumage reste possible par l'API, et la décision de le refuser revient au porteur).
- **Le geste avant le lien**, trois niveaux : `super_admin` voit dépli, « Allumer », menu, « Nouvelle cible », « Défaire », gestes de la demande ; `support` ne voit **aucun** d'eux ; `viewer` lit « Réservé » sans requête.
- **Pas de régression** (inventaire « à garder » des §§ 6-7) : réglages d'un site (portée et son explication, découverte et « Ce site ne propose pas de sitemap… », fréquence 60 à 10 080, pages 1 à 20, URL de départ 10 au plus sur les hôtes permis, valeur par défaut rappelée) ; 11 motifs d'arrêt traduits ; états des passages ; encart de la demande (états bloquants, 8 issues traduites, « Reprendre en mon nom », « Rafraîchir maintenant », avertissement de coût) ; filtres des cibles (état, origine) ; panneau de cible (critères du référentiel, aperçu en phrase, « … l'épinglera », refus d'un doublon de cible avec lien) ; fiche d'une cible (résumé en une phrase, Régler, Pause/Reprendre, Épingler, Retirer avec confirmation, chiffres, annonces trouvées paginées) ; révisions (opérations, motifs, écartées, « Défaire » et le 409 `revision_superseded` expliqué).

## Delta à produire

- [x] `RadarCollecte` refaite (lignes dépliables, synthèse, menu, avertissement) ; `RadarCibles` et `EncartDemande` (repli, entonnoir, Sites, libellés d'origine) ; `RadarCibleFiche` et `RevisionsDemande` sous la tête commune.
- [x] `SousNavigation` Sites · Cibles · Révisions de l'IA ; « Collecte » allumée sur les quatre adresses.
- [x] Références gelées de `console-f12-collecte` a=a et fiche de fidélité.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — Site éteint : aucun « Lancer un passage » dans le DOM ; site allumé : présent dans le menu du site avec « en votre nom, sur le budget d'IA » ; ablation : rendre le geste sans tester `enabled` → rouge.
- [x] AC2 — **Geste, trois niveaux** : au `support`, aucun bouton « Allumer », « Éteindre », « Nouvelle cible », « Défaire », ni dépli de réglage (requêtes par rôle) ; ablation : retirer le `<Geste>` de « Nouvelle cible » → le test du `support` rougit ; au `super_admin`, tous ; `viewer` : « Réservé », aucune requête `radar/*` (ablation : monter la page avant la garde → rouge).
- [x] AC3 — `active_targets_reading = 0` sur un site en portée ciblée : l'avertissement est rendu avec « Poser une cible » (au `super_admin` ; au `support`, l'avertissement sans le bouton).
- [x] AC4 — La synthèse rend les sommes de `crawl/summary` ; « Nouvelles : 6 › » a pour `href` `/super-admin/radar?stage=all&run=<id>`.
- [x] AC5 — Table des cibles : colonnes Trouvées · Relues · Contactées · Publiées depuis `funnel` ; le mot « Opérateur » n'apparaît pas comme origine.
- [x] AC6 — `/super-admin/radar/targets/12` allume l'entrée « Collecte » de la colonne et l'onglet « Cibles ».
- [x] AC7 — `support` : le sous-titre de la page est rendu **et** la phrase de lecture seule.
- [x] AC8 — Non-régression : `collecte/__tests__/RadarCollecte.test.tsx`, `RadarCollecte.tck-2438`, `.tck-2467`, `.tck-2469`, `cibles/__tests__/RadarCibles.test.tsx`, `RadarCibleFiche.test.tsx`, `RevisionsDemande.test.tsx`, `EncartDemande.test.tsx` gardés sans être affaiblis ; le panneau de cible (`PanneauCible`, aucun test propre au 2026-12-03 : aperçu en phrase, « … l'épinglera », refus d'une cible en double avec lien) couvert par un test neuf nommé dans la PR.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3067.json` : les neuf écrans cités, persona et route, état reproduit, rôles des composants de données, zones identiques (coque, tête d'état), alias ; références gelées par ce ticket.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table des passages tient sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Le refus côté API d'un passage sur un site éteint (tranché ci-dessus).
- Cibles en panneau latéral (approche C, écartée).

## Notes d'implémentation

_(à remplir par implementing-specs)_

> **Relevé de TCK-3064 (2026-12-03, ajout de la session)** : l'entonnoir des cibles et le rendement par site ne reviennent que sur demande — `include=funnel` (`GET admin/radar/targets`) et `include=yield` (`GET admin/radar/crawl/sources`). Les sources disparues : `filter[source_gone]=1` sur `GET admin/radar/listings`.

## Livraison

- **Collecte à trois onglets** : `collecte/TeteDeLaCollecte.tsx` (état du mécanisme, `SousNavigation` à comptes, sous-titre + lecture seule), `LigneDuSite.tsx` (ligne dépliable, menu « ⋯ » du site allumé, avertissement « Portée ciblée sans cible active »), `SyntheseDeLaCollecte.tsx` (`crawl/summary?days=7`), `PassagesDeLaCollecte.tsx` (« 6 › » → `hrefDesAnnonces({ filtre: 'all', passage })`). Cibles : entonnoir (`include=funnel`), « lue par », origines « Posée par l'équipe / Tirée de la demande », demande repliée en une ligne (dépli au `super_admin`). Fiche et Révisions sous la même tête.
- **Défaut corrigé en chemin** : `fetchRadarCrawlSummary` passait `days` par `buildQueryString`, qui le laissait tomber (le test AC4 l'a vu).
- **Tests** : `Collecte.tck-3067.test.tsx` (17, harnais `rendre`/`doublerLApi`) et `PanneauCible.test.tsx` (4, AC8) ; les 8 fichiers anciens adaptés au dépli/menu, sans retrait d'assertion d'écriture. Le viewer de `RadarCibles.test.tsx` passe par `GardeDePageDeConsole`.
- **Ablations (rouge puis md5 restauré)** : `{source.enabled ? …}` → `true` (AC1) ; `<Geste>` de « Nouvelle cible » retiré (AC2 support) ; page montée avant `garderPageDeConsole` (AC2 viewer).
- **Écart assumé (AC2)** : le support n'a plus de dépli. Portée et découverte se lisent dans la ligne du site ; les URL de départ ne se lisent plus (tck-2438 AC5 réécrit en absence de champ).
- **Fidélité** : références `console-f12-collecte` gelées (27), fiche `fidelite/TCK-3067.json`. AC-F6 mesuré : table des passages 940/940 à 1280, débord 0 à 768/1024/1280. Relevé a-1 (support) : 1440 → 32 conformes · 63 écarts · 27 absents · 6,08 % ; téléphone → 12 · 16 · 19 · 9,51 % (données de dev). AC-F2 à F5 restent à la PR : les autres écrans, sous une charge de 26/8, n'ont pas été relevés.
- **Écarts à la maquette** : sous-titre `crawl.subtitle` (ticket), pas de filtre « Site » des passages, ni montant du budget d'IA, ni « Désépingler », ni lien externe du site ; fréquence en champ 60–10 080.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes (2026-12-03, clôtures du 2026-12-04) : voir l'historique git. Relevé frais de chaque écran sur les trois appareils (téléphone 390 × 844, bureau 1440 et 1280 à la densité ×0,9), en série (`--attente 2500`), à la persona de la fiche — le téléphone à celle de `persona_par_appareil` quand la maquette le dessine à un autre niveau. Mesures dans `TCK-3067.json` ; rapports `takussan-web/.fidelite/CLO3/radar/TCK-3067/` (non versionnés). Fixtures (lectures seules, `--fixtures`) : `collecte-site-allume.json` sur tous les écrans — `crawl/sources` rend Expat-Dakar allumé au nom d'un opérateur (aucun site n'est allumé en dev, et les sites sont une liste fixe : un semis ne peut pas l'ajouter) ; `cible-trouvailles.json` sur a-3 — trois annonces trouvées par la cible (la base n'en rattache aucune). Les écrans du super-admin (0, 2 à 7) se relèvent au téléphone en `console-support` (`persona_par_appareil`) : toutes les maquettes téléphone sont `CollecteTelephone`, dessinée au niveau support.

| Écran | Appareil | Persona | Conformes | Écarts | Absents | % pixels | Zones (%) |
|---|---|---|---|---|---|---|---|
| collecte a-0 | téléphone | support | 27 | 18 | 23 | 9,46 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-0 | bureau-1440 | super-admin | 69 | 80 | 50 | 7,76 | rail 0,09 · colonne 0,15 |
| collecte a-0 | bureau-1280 | super-admin | 69 | 80 | 50 | 8,11 | rail 0,09 · colonne 0,15 |
| collecte a-1 | téléphone | support | 27 | 18 | 23 | 9,46 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-1 | bureau-1440 | support | 65 | 61 | 27 | 5,95 | rail 0,17 · colonne 0,15 |
| collecte a-1 | bureau-1280 | support | 65 | 61 | 27 | 6,15 | rail 0,17 · colonne 0,15 |
| collecte a-2 | téléphone | support | 27 | 4 | 30 | 10,65 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-2 | bureau-1440 | super-admin | 63 | 47 | 45 | 4,77 | rail 0,09 · colonne 0,15 |
| collecte a-2 | bureau-1280 | super-admin | 63 | 47 | 45 | 5,12 | rail 0,09 · colonne 0,15 |
| collecte a-3 | téléphone | support | 27 | 4 | 30 | 25,54 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-3 | bureau-1440 | super-admin | 59 | 28 | 39 | 25,59 | rail 0,09 · colonne 0,15 |
| collecte a-3 | bureau-1280 | super-admin | 59 | 28 | 39 | 23,3 | rail 0,09 · colonne 0,15 |
| collecte a-4 | téléphone | support | 27 | 4 | 30 | 10,65 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-4 | bureau-1440 | super-admin | 83 | 61 | 50 | 4,64 | rail 0,09 · colonne 0,15 |
| collecte a-4 | bureau-1280 | super-admin | 83 | 61 | 50 | 4,87 | rail 0,09 · colonne 0,15 |
| collecte a-5 | téléphone | support | 27 | 4 | 20 | 7,54 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-5 | bureau-1440 | super-admin | 61 | 23 | 16 | 3,07 | rail 0,09 · colonne 0,15 |
| collecte a-5 | bureau-1280 | super-admin | 61 | 23 | 16 | 3,34 | rail 0,09 · colonne 0,15 |
| collecte a-6 | téléphone | support | 27 | 18 | 23 | 9,46 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-6 | bureau-1440 | super-admin | 68 | 68 | 58 | 7,51 | rail 0,09 · colonne 0,15 |
| collecte a-6 | bureau-1280 | super-admin | 68 | 68 | 58 | 8 | rail 0,09 · colonne 0,15 |
| collecte a-7 | téléphone | support | 27 | 4 | 30 | 10,65 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-7 | bureau-1440 | super-admin | 64 | 52 | 53 | 6,67 | rail 0,09 · colonne 0,15 |
| collecte a-7 | bureau-1280 | super-admin | 64 | 52 | 53 | 7,19 | rail 0,09 · colonne 0,15 |
| collecte a-8 | téléphone | support | 27 | 18 | 23 | 9,46 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-8 | bureau-1440 | support | 65 | 61 | 27 | 5,95 | rail 0,17 · colonne 0,15 |
| collecte a-8 | bureau-1280 | support | 65 | 61 | 27 | 6,15 | rail 0,17 · colonne 0,15 |

Zones (la fiche étend `TCK-3036.json`) : rail 0,09 à 0,17 %, colonne 0,15 %, en-tête du téléphone 0,01 %, **barre d'onglets 0 %** sur les neuf écrans (7,18 % venait du relevé en super-admin : écart résolu par la persona, ADR-0142 § « La coque gelée » réécrit). a-4 au bureau, que le voile de l’ancien panneau sortait du compte (rail 99,7 %), y rentre depuis le lot fidélité 5 (voile `foreground/12` de la maquette, ci-dessous) : rail 0,09 %, colonne 0,15 %. **AC-F4 coché.**

**Écarts acceptés, par catégorie**

1. Donnée : 4 passages au lieu de 28, comptes de l'entonnoir (la cible n° 3 du jeu de dev : 0 trouvée ; la maquette : 23), titres et dates des cibles, « 1 site allumé sur 2 » ; les annonces trouvées (fixture) ne sont pas celles de la maquette.
2. Brique partagée : en-têtes en capitales de `DataTable` (catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; comptes de `SousNavigation` en chiffre simple ; `StatusBadge` 22/12 (« Active », « Épinglée » ; même décision de système) ; `Button` sm ; icônes de la coque.
3. Encre opaque : encres translucides de la colonne et des libellés.
4. Choix assumé (Livraison, « Écarts à la maquette ») : pas de filtre « Site » des passages, ni montant du budget d'IA, ni « Désépingler », ni lien externe du site ; fréquence en champ ; colonne « Instantanés » et ligne « Planifié / Manuel » des passages (table existante gardée). La fiche d'une cible garde, sous l'en-tête de la Collecte, ses onglets et sa ligne de chiffres (« Fiche et Révisions sous la même tête », Livraison) : d'où le décalage vertical de ses annonces trouvées. Le panneau « Nouvelle cible » (a-4) : voir « Formulaire « Nouvelle cible » aligné sur a-4 » ci-dessous (lot fidélité 5).
5. Appariement de l'outil : le téléphone des neuf écrans est comparé à la seule vue Sites (`CollecteTelephone`) : a-3 au téléphone (25,5 %) compare la fiche d'une cible à la liste des sites ; les perturbateurs du bureau (« Régler Expat-Dakar », « Nouvelle cible ») n'ont pas de cible au téléphone, où la maquette ne les ouvre pas ; les rôles de ligne des autres onglets sont absents des écrans qui ne les montrent pas.

**Défauts corrigés dans cette passe** : la carte d'une annonce trouvée (`CarteAnnonceTrouvee`) se lit de haut en bas comme la maquette — photo en tête sur toute la largeur (16/9), étape, titre 13 px, puis « quartier · prix · site » —, au lieu d'une vignette de 112 px à gauche.

#### Formulaire « Nouvelle cible » aligné sur a-4 (lot fidélité 5, 2026-12-04)

Résolu, lot fidélité 5 : la ligne de catégorie 4 qui gardait l'ancien panneau (nom, transaction en trois choix, 16 types en tuiles, villes puis quartiers en deux listes, sections, état initial) est retirée. Le panneau (`PanneauCible.tsx`, `ChoixDesLieux.tsx`) suit maintenant la maquette :
- 520 px au bureau, sous le liseré de 4 px, ombre `panneau`, voile `foreground/12` posé au point d'appel (`className` / `overlayClassName` de `SheetContent`, `ui/sheet.tsx` intact) ;
- tête « Nouvelle cible » et la phrase de la maquette, **sans champ « Nom »** (décision de la session, option b, ci-dessous), puis les lieux en un seul champ de jetons (« Ngor · Dakar »), le type en cinq puces (« N autres types » déplie les seize ; un type choisi reste visible), Transaction (Location / Vente, aucun des deux pour les deux) et Chambres, Prix minimum et maximum, Meublé et Fraîcheur sur deux colonnes, les sites qui la lisent avec « · allumé » ou « · éteint : ne lira rien tant qu'il n'est pas allumé » (`crawl/sources`), l'aperçu en encart avec la ligne de l'observatoire (`observatory?fields[radar_observatory]=supply_gap` : parmi les quartiers de la cible, celui où il manque le plus de biens) ; pied « Annuler » à gauche, « Poser la cible » à droite.
- Contrat API inchangé : `POST targets` `{name, criteria}` avec les onze clés, `name` dérivé des critères ; `PATCH` des seuls changements. Une fourchette de chambres, une fraîcheur hors des choix courts et un type replié se lisent et ne partent pas modifiés. Validation et messages gardés : sans critère, pas de nom à dériver (bouton éteint) ; au réglage, nom exigé (bouton éteint), refus `radar.targets.*` lus par leur code, doublon avec son lien, « … l'épinglera ».

| Écran | Appareil | Persona | Conformes | Écarts | Absents | % pixels | Zones (%) |
|---|---|---|---|---|---|---|---|
| collecte a-4 | téléphone | support | 27 | 4 | 30 | 10,65 | en-tête du téléphone 0,01 · barre d'onglets 0 |
| collecte a-4 | bureau-1440 | super-admin | 83 | 61 | 50 | 4,64 | rail 0,09 · colonne 0,15 |
| collecte a-4 | bureau-1280 | super-admin | 83 | 61 | 50 | 4,87 | rail 0,09 · colonne 0,15 |

Avant : 1440 → 63 · 64 · 115 · 69,05 % ; 1280 → 63 · 64 · 113 · 65,18 %. Avec un champ « Nom » en tête (première version de ce lot) : 65 · 79 · 54 · 7,24 % et 7,8 %. Relevé rempli comme la maquette (perturbateur et fixtures décrits dans la fiche, écran 4). Rapports : `takussan-web/.fidelite/CLO6/TCK-3067/`. Le reste des écarts et absents de ces deux rapports est la liste des cibles sous le voile, déjà classée par a-2.

**Décision de la session — le nom d'une cible créée est dérivé (option b, 2026-12-04).** La maquette n'a pas de champ « Nom » ; l'API exige `name` (`required`, 120 au plus) et ne change pas. À la création, le front dérive le nom des critères (`nomDerive`, `criteres.ts`) dans la forme des noms de la liste des cibles de la maquette (« Villas à vendre aux Almadies », « Studios meublés au Plateau », « F3 à louer à Mermoz et Sacré-Cœur » : types au pluriel, meublé accordé, transaction, lieux) : « Villas à louer · Ngor et Almadies », « Terrains · Dakar ». Les lieux suivent « · » et non « à / au / aux » : l'article dépend du nom du lieu, que le référentiel ne porte pas. Sans type, transaction, meublé ni lieu, le nom est l'aperçu. Coupé à 120 (« … »). Aucun suffixe : l'API ne juge pas le nom unique (l'index `radar_targets_live_signature_unique` porte sur l'empreinte des critères, refus `radar.targets.duplicate`). « F3 » de la maquette (appartement de trois pièces) n'est pas reproduit : les critères disent des chambres, pas des pièces. Le réglage d'une cible garde le champ « Nom » pour la renommer. Clés `form.derivedName.*` (fr, en ; wo = fr).

Écarts du panneau, par catégorie :
1. Donnée : « 2500000 » saisi contre « 2 500 000 F CFA / mois » ; la ligne de l'observatoire vient d'une fixture (la base de dev n'a aucun manque positif : `radar_online` = 0 partout).
2. Brique partagée : bordure transparente de `Button` (« Poser la cible », « Annuler », « Fermer » ; résolu, lot fidélité 5) ; encre de « Annuler ».
3. Encre opaque : libellés des champs en `text-encre-douce` au lieu de `foreground/80`.
4. Choix ou contrat : l'aide « Aucun site coché : tous les sites allumés la lisent. » (`sites` vide = tous ; elle décale l'aperçu de 21 px) ; l'unité « F CFA » en suffixe fixe ; Chambres, Meublé et Fraîcheur en listes (chevron, marge du déclencheur) plutôt qu'en boîtes statiques ; plus d'état initial « En pause » (absent de la maquette ; la fiche met en pause).
5. Appariement de l'outil : « Indifférent » (texte du produit apparié à la boîte de la maquette) ; « Aucun » et « Ajouter un quartier… » sont des placeholders, que l'outil ne relève pas. Au téléphone, la maquette a-4 est `CollecteTelephone` au niveau support : le panneau n'y est pas dessiné. Mesure à 390 × 844, panneau ouvert en super-admin : `scrollWidth − innerWidth = 0`, aucun élément ne déborde du panneau (390 px), corps sans défilement horizontal.

Tests : `criteres.test.ts` (le nom dérivé : forme, accord, villes, repli sur l'aperçu, 120 caractères, anglais) ; `PanneauCible.test.tsx` (soumission sans champ « Nom » et `name` dérivé envoyé, aucun critère → rien ne part, champ « Nom » présent et exigé au réglage, refus `empty_criteria` lu par son code, sites et leur état, valeurs hors des choix courts gardées au `PATCH`, lieux en jetons et ville ouverte, ligne de l'observatoire) ; ablations : le nom saisi envoyé à la place du nom dérivé → rouge (3 cas) ; le nom retiré de `pret` → rouge ; la garde du plafond de chambres retirée → rouge ; le filtre par quartier de la cible retiré → rouge. `RadarCibles.test.tsx` mis à jour (« Poser la cible », Location, nom dérivé « Studios à louer »).

#### Décision — la fiche d'une cible au téléphone garde la coque de Collecte

Décision de la session (2026-12-04) : `/super-admin/radar/targets/[id]` ne déclare **pas** d'en-tête de détail au téléphone. La maquette retenue est la référence (ADR-0106) : `f12-collecte.tsx` associe l'écran « Fiche d'une cible » à `mobile: CollecteTelephone`, et `references/console-f12-collecte/a-3-telephone.json` montre la fiche dans la vue Collecte (« Collecte », pastille « Console », barre d'onglets, sans flèche). La zone « en-tête du téléphone » y est à **0,01 %** (relevé du bloc ci-dessus). La règle d'ADR-0142 (amendement du 2026-12-03) « une fiche se déclare » (`DeclarerEnTete forme="detail"`) **cède ici à la maquette retenue** ; `RadarCibleFiche.tsx` reste inchangé. Une fiche de cible avec flèche au téléphone demanderait d'abord une nouvelle maquette retenue.

**AC-F2 et AC-F3 cochés** : le dialogue (a-4) et la fiche d'une cible (a-3), non jugés à la clôture précédente, sont classés ci-dessus ; chaque écart et absent a sa catégorie.
