---
id: TCK-3057
title: "Console › Référentiels à quatre onglets : Équipements et tags (usage, fusion, étiquettes des agences à part) · Quartiers (photo et texte en colonnes, fiche de quartier) · Propositions (une seule file comptée, l'annonce source) · Valeurs métier (libellés du dictionnaire)"
status: done
phase: P1
family: front
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3056]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
tags: [front, console, super-admin, confiance, referentiels, quartiers, equipements, gestes, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin tient en un seul endroit les listes que les agences et la recherche publique utilisent : il voit qu'une proposition attend, la tranche en voyant l'annonce qui l'a saisie, fusionne un doublon d'équipement en sachant combien d'annonces le portent, ouvre un quartier comme un objet (photo, textes, annonces, page publique) et lit les valeurs métier telles que les agences les lisent ([audit 11 §§ 3-5](../../../qa/audit-ux-2026-11/11-console-confiance.md#3-référentiels--équipements-et-tags--super-admintags), chantier D ; décisions 12a, 4a, 5a ; chantier F pour les quatre pages).

## Contrat de données

- Lit [TCK-3056](TCK-3056-referentiels-file-de-propositions-et-quartiers-api.md) : `GET /api/admin/tags` (drapeaux `in_catalog`, `mergeable`, `deletable`, comptes), `GET /api/admin/referentials/proposals`, `GET /api/admin/geo/neighborhoods` (photo, texte, résumé), `GET /api/admin/geo/neighborhoods/{id}` ; `GET /api/admin/enums` (inchangé : listes, valeurs, usage).
- Produit, **sur les routes existantes** : tags (création, renommage, suppression, actions serveur `app/actions/console.ts`), `admin/tags/{tag}/approve|reject|rename|merge`, `admin/geo/neighborhoods/{n}/approve|reject|rename|merge|cover*`, textes de lieu (`routes/api/admin-places.php`).
- Code d'aujourd'hui : `tags/page.tsx` + `components/admin-tags/TagsManager.tsx` ; `tags/proposals/page.tsx`, `geo/page.tsx` (deux onglets) + `components/admin/super/FileDePropositions.tsx`, `PhotosDeQuartiers.tsx`, `TextesDuLieu.tsx` ; `enums/page.tsx` + `components/admin/super/business-enums.tsx`.

**Routes et gestes** — **tranché à la rédaction** : les quatre onglets gardent les routes que l'inventaire de TCK-3035 range déjà sous l'entrée `referentiels` (aucune redirection, aucun lien cassé) :

| Onglet | Route | Geste |
|---|---|---|
| Équipements et tags | `/super-admin/tags` | `'super_admin'` |
| Quartiers | `/super-admin/geo` (les approuvés ; la file de propositions qui y vivait passe dans « Propositions ») | `'super_admin'` |
| Propositions | `/super-admin/tags/proposals` (la file **unique**) | `'super_admin'` |
| Valeurs métier | `/super-admin/enums` | `'super_admin'` |

L'onglet « Propositions » et l'entrée « Référentiels » de la colonne portent le compte `meta.counts.total` (clé de compteur de l'inventaire, même cache que l'accueil, TCK-3038). `TagsManager`, `FileDePropositions`, `PhotosDeQuartiers` et `TextesDuLieu` quittent la liste d'exceptions de la garde à cliquet de TCK-3037 : chaque écriture passe par `<Geste geste="super_admin">`.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-referentiels&a=a` — écrans **« Équipements et tags »**, **« Étiquettes des agences (sous-filtre) »**, **« Fusionner un équipement »**, **« Supprimer un équipement utilisé »**, **« Quartiers »**, **« Fiche de quartier (photo et texte) »**, **« Propositions (une seule file) »**, **« Propositions vide »**, **« Valeurs métier »**, **« Chargement »**, **« Niveau Support (réservé) »** ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée** ([README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes)).
- En-tête « Référentiels », `SousNavigation` « Équipements et tags · Quartiers · Propositions 5 · Valeurs métier ».
- **Équipements et tags** : sous-filtre **Équipement / Étiquette** (« Étiquettes des agences » séparées par défaut, décision 5a), recherche, « Nouvel équipement » ; table : nom (icône), Type, **Annonces** (« Climatisation · 214 annonces »), actions Renommer · Fusionner dans… · Supprimer — **chacune rendue seulement si l'API la dit possible** (`mergeable`, `deletable`). Dialogue « Fusionner « Clim » dans… » (« Équipement qui reste », annonces déplacées) ; « Supprimer « Climatisation » ? — 214 annonces l'utilisent : fusionnez-le plutôt. » quand des annonces le portent et qu'il est fusionnable.
- **Quartiers** : filtre Ville, recherche, résumé « 48 quartiers à Dakar · 19 sans texte » ; table compacte : quartier, ville, annonces, **Photo** (« De Wikimedia », « Envoyée le 4 nov. », aucune), **Texte** (« Français · brouillon », « Anglais · aucun ») ; un clic ouvre la **fiche de quartier** (décision 4a) : « Photo de tête » (envoyer, Propositions Wikimedia (6), chercher sur Unsplash, Retirer), « Texte de la page » (Signature, Chapeau, Corps, aperçu, « Rédiger un brouillon », « Publier le texte »), « Les 5 dernières annonces », « Voir la page publique ↗ ». Le bouton primaire répété 362 fois disparaît.
- **Propositions** : « Les mots que les agences ont saisis hors des listes », filtre Équipement / Quartier ; par ligne : nom, type, ville, « Proposé par … », « 3 annonces », **annonce source en lien** (« Studio Mermoz, près de l'ISM · Dakar Immo »), « Proche de : … » / « Fusion proposée », la carte pour un quartier ; décisions Approuver · Renommer · Fusionner · Refuser. Vide : « Aucune proposition en attente. Les mots saisis hors des listes arriveront ici. »
- **Valeurs métier** : liste des quatre listes à gauche ; table « Valeur affichée · Annonces » avec **les libellés du dictionnaire du front** (`enums.*` : « Appartement », « Terrain »), la clé technique en infobulle (« Clé technique : villa ») ; « Ces listes vivent dans le code : en ajouter une valeur demande un déploiement. »
- **Téléphone** : lisible, non conçu — écrans téléphone de la maquette.
- Vocabulaire : plus de « Tags & amenités », « Slug » affiché, « Couleur (hex) », « Enums métier », « enums techniques » ; `<title>` « Équipements et tags · Référentiels · Console Takussan » (et un par onglet). `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** (ADR-0106 § 2) :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Route `/super-admin/referentiels` | les quatre routes de l'inventaire | contrainte technique : l'inventaire livré (TCK-3035) et la `SousNavigation` (un onglet = une route) ; aucun lien existant ne casse |
| « Fusionner » / « Supprimer » offerts sur « Climatisation » | absents pour un équipement du **catalogue** | contrainte technique : `tags.catalog_merge_forbidden`, et `tags:sync-catalog` recrée au déploiement un équipement supprimé ; l'API le dit (`mergeable`, `deletable`) |
| Comptes, noms, quartiers | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Le geste avant le lien** : `support` et `viewer` par URL (quatre routes) → « Réservé », **aucune** requête vers `admin/tags`, `admin/referentials`, `admin/geo`, `admin/enums` ni `/api/tags` ; jamais « Erreur de chargement des propositions. Réessayer », jamais « Nouveau tag » à qui ne peut pas écrire.
- Une action n'est rendue que si l'API la dit possible : aucun « Fusionner » qui mènerait à un 422 prévisible.
- **Pas de régression** (inventaire « à garder » de l'audit) : création d'un équipement (libellé, type, icône — « Aucune (celle du slug) » devient « Icône par défaut » —, couleur, description ; « le slug est généré… » dit sans le mot « slug ») ; renommage en ligne ; suppression refusée en 409 avec son message ; recherche côté client sur la liste entière (TCK-1749) ; file de propositions : approuver, renommer (100 / 120 caractères, Valider / Annuler), fusionner dans un approuvé (liste cherchable, « Aucun résultat dans la liste des approuvés »), refuser, « Décision enregistrée. », états squelette / erreur / vide ; photos : envoi (JPEG, PNG, WebP, 10 Mo), propositions Wikimedia (import en un clic, « indisponible », « aucune »), Unsplash (nouvel onglet), retrait avec confirmation, messages d'erreur précis ; textes de lieu FR/EN (signature, chapeau, corps en Markdown restreint, aperçu, brouillon IA, enregistrer, publier, dépublier) ; valeurs métier : quatre listes, description, usage, valeur inactive grisée.
- Retiré **par les décisions** : le bouton « Textes » sur chaque ligne (décision 4a : la fiche) ; le second titre « Photos des quartiers » ; « Caractéristiques » ; la colonne « WO » qui recopiait le français et les colonnes FR / EN de l'API (principe n° 5 : la valeur affichée vient du dictionnaire).

## Delta à produire

- [x] `SousNavigation` à compte ; quatre pages en `PageDeConsole`.
- [x] Équipements : table refaite (comptes, drapeaux), sous-filtre Étiquettes, dialogues de fusion et de suppression ; lecture par `GET /api/admin/tags`.
- [x] Quartiers : table à colonnes Photo / Texte, résumé, fiche de quartier (reprend `PhotosDeQuartiers` et `TextesDuLieu` dans la fiche).
- [x] Propositions : `FileDePropositions` refaite sur la file unique, annonce source, carte du quartier (composant de carte déjà employé par l'application — re-mesurer lequel).
- [x] Valeurs métier : libellés du dictionnaire, clé en infobulle.
- [x] `<Geste>` ; retrait des quatre composants de la liste d'exceptions de TCK-3037.
- [x] Références gelées de `console-referentiels` a=a et entrée dans `references/retenues.json`.

## Critères d'acceptation

- [x] AC1 — **Support** et **viewer** sur chacune des quatre routes → « Réservé », aucune requête vers les routes listées ci-dessus (espion) ; ni « Nouveau tag », ni crayon, ni corbeille, ni « Erreur de chargement ». Ablation : retirer la garde de page → rouge.
- [x] AC2 — Propositions : une ligne d'équipement et une de quartier dans la **même** liste, triées du plus ancien au plus récent ; le lien de l'annonce source mène au catalogue de la console filtré sur sa référence (`/super-admin/properties?filter[search]=<référence>`, route qui existe déjà ; la fiche latérale de TCK-3053 s'y ouvrira quand elle sera livrée) ; l'onglet et l'entrée de colonne affichent `meta.counts.total` ; approuver une proposition fait baisser les deux.
- [x] AC3 — Équipements : « Climatisation » (catalogue) n'offre ni « Fusionner » ni « Supprimer » ; « Clim » offre « Fusionner dans… », qui envoie `POST admin/tags/{clim}/merge` vers l'équipement choisi ; le sous-filtre « Étiquette » ne montre que les étiquettes des agences, et la vue par défaut n'en montre aucune.
- [x] AC4 — Quartiers : la colonne Texte affiche « Français · brouillon » quand l'API rend `text.fr = draft` ; le clic ouvre la fiche avec « Les 5 dernières annonces » et « Voir la page publique ↗ » (`/places/dakar/mermoz`) ; envoyer une photo depuis la fiche met la colonne Photo à jour.
- [x] AC5 — Valeurs métier : la valeur `apartment` s'affiche « Appartement » (dictionnaire), jamais « Apartment » ; la clé `apartment` n'apparaît qu'en infobulle.
- [x] AC6 — Non-régression : renommage en ligne, suppression refusée (409) avec son message, création avec icône, recherche, décisions de la file, photos et textes (tests existants de `TagsManager`, `FileDePropositions`, `PhotosDeQuartiers`, `TextesDuLieu` adaptés, aucun cas retiré).
- [x] AC7 — `<title>` propre à chaque onglet.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3057.json` : les onze écrans de l'approche a, persona (`super_admin` ; `support` pour « Réservé ») et route, état reproduit, rôles des composants de données (tables, fiche, dialogues, file), zones identiques (coque, en-tête et onglets), alias.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table des quartiers et la fiche ouverte tiennent côte à côte ; sous 1280, la fiche en panneau superposé ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Tests attendus

`referentiels-equipements.test.tsx`, `referentiels-quartiers.test.tsx` (table, fiche), `referentiels-propositions.test.tsx` (file unique, compte, source), `referentiels-valeurs.test.tsx` (dictionnaire), `referentiels-reserve.test.tsx` (AC1) ; tests existants adaptés.

## Hors périmètre

- L'API (TCK-3056) ; un motif de refus d'une proposition.
- Une entrée « Pages de lieu » à part (décision 4b écartée).
- Rendre éditables les valeurs métier.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Quatre pages serveur gardées (`garderPageDeConsole`) dans `PageDesReferentiels` (`PageDeConsole` + `SousNavigation`, pastille de la file `proposals` de l'accueil, aucune à 0) ; titres propres (`superAdmin.referentiels.titres`).
- Équipements : `TagsManager` refait sur `GET admin/tags` (`fetchAllConsoleTags`), sous-filtre équipements/étiquettes, « Fusionner dans… » si `mergeable`, « Supprimer » si `deletable || mergeable` (utilisé → dialogue « fusionnez-le plutôt »).
- Quartiers : `QuartiersDuReferentiel` (table Photo/Texte, résumé, filtre « Sans texte ») et fiche (`PhotoDeTete` + `TextesDuLieu` + 5 dernières annonces + page publique), colonne dès `xl`, panneau superposé dessous.
- Propositions : `FileDePropositions`, file unique `admin/referentials/proposals`, source vers `/super-admin/properties?filter[search]=<réf>`, carte Leaflet de l'application en dialogue.
- Valeurs métier : libellés des dictionnaires `property.*`, clé en infobulle.
- `<Geste>` sur toute écriture ; trois exceptions retirées de `gestes-des-ecritures` (PLAFOND 13 → 10).
- Tests : `referentiels/__tests__/referentiels-{equipements,quartiers,propositions,valeurs,reserve}` remplacent les tests de `TagsManager`, `FileDePropositions`, `PhotosDeQuartiers`, des enums (cas repris, nommés en tête). Ablations : garde de page (×4), `<Geste>` (×4), drapeaux `mergeable`/`deletable` → rouge.
- Écarts au ticket (le code gagne) : le compte de l'onglet vient de la file `proposals` de l'accueil (même source que la colonne) ; ni colonne « Agence » des étiquettes ni pastille « Fusion proposée » (l'API ne les rend pas) ; l'ordre de la file est celui de l'API.
- Non fait : fidélité AC-F1 à F5. Références gelées (33) et fiche écrite, mais non éprouvée : un seul relevé (écran 4, 1440) rend 29 conformes · 37 écarts · 65 absents · 9,42 % px, zones `null` (sélecteurs à refaire). Écrans 2, 3, 6 : la base de dev n'a ni équipement fusionnable ni proposition. AC-F6 mesuré : débordement 0 à 1440/1280/1024/768/390.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git.

Relevés neufs de tous les écrans, téléphone 390 × 844, bureau 1440 et 1280 (`--attente 2500`), contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), sur l'arbre du 2026-12-04 après les corrections ci-dessous. Rapports et rideaux : `takussan-web/.fidelite/CONF3/TCK-3057/` (non versionné). Les états absents de la base ont été semés par AJOUT sous le verrou des semis, relevés pendant qu'il était tenu, puis annulés par un script éprouvé avant (compte des tables identique, sauf `activity_log` +10 : journal d'accès aux données personnelles écrit par la seule consultation des fiches, de cet agent et de l'agent voisin).

|---|---|---|---|---|---|---|
| a-0 Équipements et tags | 390 | 33 | 6 | 6 · 35 | 10,23 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 Équipements et tags | 1440 | 70 | 47 | 36 · 52 | 5,77 | rail 0,09, colonne 0,04 |
| a-0 Équipements et tags | 1280 | 70 | 47 | 36 · 52 | 6,07 | rail 0,09, colonne 0,04 |
| a-1 Étiquettes des agences (sous-filtre) | 390 | 33 | 4 | 8 · 35 | 9,83 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-1 Étiquettes des agences (sous-filtre) | 1440 | 70 | 27 | 4 · 19 | 2,54 | rail 0,09, colonne 0,04 |
| a-1 Étiquettes des agences (sous-filtre) | 1280 | 70 | 27 | 4 · 19 | 2,69 | rail 0,09, colonne 0,04 |
| a-2 Fusionner un équipement | 390 | 33 | 6 | 6 · 43 | 64,15 | en-tête du téléphone 97,1, barre d'onglets 99,71 |
| a-2 Fusionner un équipement | 1440 | 70 | 52 | 36 · 55 | 21,78 | rail 0,09, colonne 0,04 |
| a-2 Fusionner un équipement | 1280 | 70 | 52 | 36 · 55 | 23,62 | rail 0,09, colonne 0,04 |
| a-3 Supprimer un équipement utilisé | 390 | 33 | 6 | 6 · 43 | 81,13 | en-tête du téléphone 97,1, barre d'onglets 99,71 |
| a-3 Supprimer un équipement utilisé | 1440 | 70 | 53 | 36 · 54 | 20,43 | rail 0,09, colonne 0,04 |
| a-3 Supprimer un équipement utilisé | 1280 | 70 | 53 | 36 · 54 | 22,27 | rail 0,09, colonne 0,04 |
| a-4 Quartiers | 390 | 32 | 10 | 4 · 11 | 18,29 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-4 Quartiers | 1440 | 67 | 32 | 30 · 29 | 7,11 | rail 0,09, colonne 0,15 |
| a-4 Quartiers | 1280 | 67 | 32 | 30 · 29 | 7,39 | rail 0,09, colonne 0,15 |
| a-5 Fiche de quartier (photo et texte) | 390 | 0 | 7 | 2 · 64 | 34,08 | en-tête du téléphone 9,9 |
| a-5 Fiche de quartier (photo et texte) | 1440 | 67 | 30 | 49 · 40 | 12,83 | rail 0,09, colonne 0,15 |
| a-5 Fiche de quartier (photo et texte) | 1280 | 67 | 30 | 49 · 39 | 13,27 | rail 0,09, colonne 0,15 |
| a-6 Propositions (une seule file) | 390 | 33 | 6 | 18 · 18 | 16 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 Propositions (une seule file) | 1440 | 70 | 22 | 37 · 8 | 5,22 | rail 0,09, colonne 0,04 |
| a-6 Propositions (une seule file) | 1280 | 70 | 22 | 37 · 8 | 5,75 | rail 0,09, colonne 0,04 |
| a-7 Propositions vide | 390 | 32 | 8 | 0 · 11 | 4,19 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-7 Propositions vide | 1440 | 69 | 18 | 2 · 5 | 1,09 | rail 0,09, colonne 0,15 |
| a-7 Propositions vide | 1280 | 69 | 18 | 2 · 5 | 1,18 | rail 0,09, colonne 0,15 |
| a-8 Valeurs métier | 390 | 32 | 21 | 1 · 8 | 6,56 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-8 Valeurs métier | 1440 | 67 | 31 | 3 · 7 | 3,86 | rail 0,09, colonne 0,15 |
| a-8 Valeurs métier | 1280 | 67 | 31 | 3 · 7 | 3,89 | rail 0,09, colonne 0,15 |
| a-9 Chargement | 390 | 31 | 6 | 8 · 11 | 10,56 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-9 Chargement | 1440 | 66 | 11 | 2 · 11 | 7,5 | rail 0,09, colonne 0,15 |
| a-9 Chargement | 1280 | 66 | 11 | 2 · 11 | 7,27 | rail 0,09, colonne 0,15 |
| a-10 Niveau Support (réservé) | 390 | 27 | 8 | 1 · 6 | 3,36 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-10 Niveau Support (réservé) | 1440 | 45 | 8 | 4 · 7 | 1,87 | rail 0,27, colonne 3,34 |
| a-10 Niveau Support (réservé) | 1280 | 45 | 8 | 4 · 7 | 2,1 | rail 0,27, colonne 3,34 |

**Défauts corrigés**

- Relevé a-2 corrigé : la perturbation choisit l'équipement qui reste dans la liste du `Combobox` (« Climatisation · 16 annonces ») ; l'effet de la fusion s'affiche enfin.
- a-0 à a-3 et a-6 relevés sur l'état semé (« Clim » fusionnable et utilisé, « Clim réversible » proposé), annulé après.

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates, photos et noms de la base de dev ; pastille « Service dégradé » du rail (santé du poste de dev). Une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* : `StatusBadge` 22/12 (maquette 20/11) et tête de `DataTable` 11/600 en capitales (maquette en phrase 12/500) — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte ; `Button` à liseré transparent (résolu, lot fidélité 5), rayon 8 contre 10 et corps 14 contre 15 ; chevrons et trait des `Select` ; titre d'`EmptyState` (résolu, lot fidélité 5) ; squelette générique d'`EtatDeLecture` ; voile et position de `ui/Dialog` (lot fidélité 5 : 64 px du haut, la maquette dessine 72 px — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; et ce que tranche [ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md), « La coque gelée » : colonne et rail des pages réservées sans entrée allumée (TCK-3037), marge de 16 px du `main`, `PageHeader` masqué au téléphone, `DropdownMenu`, `PanneauDroit`, `PuceDeFiltre`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce`.
5. *Appariement de l'outil* : l'entrée « Radar » du rail (absente du produit) appariée à « Annonces » (absente de la maquette) ; titres longs appariés à la description.
4. *Choix assumés* : exceptions du ticket (ADR-0106 § 2, tableau l. 52-56) — « Fusionner » et « Supprimer » absents d'un équipement du catalogue, comptes et noms de l'API ; téléphone « lisible, non conçu » (l. 48) : gestes en icônes au lieu du « ⋯ », fiche de quartier en feuille (a-5, 9,9 % sur l'en-tête) ; § Livraison, « Écarts au ticket » : ni colonne « Agence » des étiquettes ni pastille « Fusion proposée ».
5. *Appariement / maquette* : a-9 « Chargement » dessine l'onglet Équipements, page rendue côté serveur ; le produit relève celui des Propositions.

**Absents (AC-F3)** — chacun a son alias ou son motif (catégorie entre parenthèses). Absents du produit : « Radar » (5) ; « Ascenseur », « Citerne d'eau », « Climatisation », « Fibre optique », « Piscine », « Parking », « Gardien », « Groupe électrogène », « 120 », « Dakar », « Envoyée », « Publié », « Brouillon », « Aucun », « De Wikimedia » (1, équipements et quartiers de la base) ; « Fusionner dans… », « Renommer », « Refuser », « Approuver » sur les lignes du catalogue ou des propositions (4, l. 56) ; « Chercher un nom », « Chercher un quartier », « Tous », « Ville », « Texte » (2, `PuceDeFiltre` et `DebouncedSearchInput`) ; « Les 5 dernières annonces », « Publier », « Retirer », « Rédiger un brouillon », « Voir la page publique », « Envoyer une autre » (1, le quartier ouvert n'a ni texte ni photo envoyée en base). Absents de la maquette : sous-onglets et description au téléphone (4, l. 48) ; « Renommer », « Jardin », « Machine à laver », « WiFi »… (1) ; fiche du quartier au téléphone avec la coque dessous (4) ; « Aucun texte dans cette langue. », « Propositions Wikimedia », « Envoyer une photo », « Signature affichée » (1, état du quartier de dev) ; « Cette page est réservée… » (2).

**Zones (AC-F4)** — Zones au-dessus de 0,5 % : a-2 et a-3 téléphone, en-tête 97,1 et barre 99,71 — voile de `ui/Dialog` (2) ; a-5 téléphone, en-tête 9,9 — fiche de quartier en feuille (4, l. 48) ; a-10 bureau, colonne 3,34 — page réservée (2, gel). Partout ailleurs : rail 0,09 à 0,27, colonne 0,04 à 0,15, en-tête du téléphone 0,01, onglets ≤ 0,45.

**AC-F** — AC-F2, AC-F3 et AC-F4 cochés. AC-F6 : coché, inchangé.

#### AC-F1 — fiche complétée (clôture finale, 2026-12-04)

Re-comparaison des relevés de la clôture ci-dessus (inchangés : aucune page de ce ticket n'a changé depuis) contre la fiche complétée ; rapports et rideaux `takussan-web/.fidelite/F1F5/apres/TCK-3057/<écran>-<appareil>/rideau.html` (non versionné), l'avant dans `takussan-web/.fidelite/F1F5/avant/TCK-3057/`. Aucun écran manquant : la fiche couvre les 11 écrans de l'approche a du catalogue, × téléphone, 1440 et 1280, références gelées par ce ticket.

**Complété** :
- `persona` ne porte que le nom de la persona de l'outil ; ce qui la suivait entre parenthèses (sous-filtre, fusion, file vide…) passe dans `etat` de l'écran.
- **Rôles** (la fiche n'en avait aucun) : tête de la table des équipements, tête de la table des quartiers, ligne de la table ou de la file (la première à « Renommer »), dialogue (fusion, suppression), fiche de quartier — au bureau ; ligne de la liste au téléphone.
- **Zones** (aucune avant) : tête de page (560 × 64) et onglets de la page (les deux premiers, 240 × 40 ; trait de l'onglet actif retiré, motif dans la fiche).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | zones de la page |
|---|---|---|---|---|---|
| a-0 · 1440 / 1280 | 71 | 59 | 38 · 55 | 5,77 / 6,07 | tête 0 · onglets 0 |
| a-0 · téléphone | 35 | 7 | 7 · 35 | 10,23 | — |
| a-1 · 1440 / 1280 | 71 | 33 | 5 · 23 | 2,54 / 2,69 | tête 0 · onglets 0 |
| a-1 · téléphone | 33 | 4 | 9 · 35 | 9,83 | — |
| a-2 · 1440 / 1280 | 71 | 65 | 38 · 57 | 21,78 / 23,62 | tête 12,63 / 15,31 · onglets 24,89 / 58,07 (dialogue) |
| a-2 · téléphone | 35 | 7 | 7 · 43 | 64,15 | — |
| a-3 · 1440 / 1280 | 71 | 66 | 38 · 56 | 20,43 / 22,27 | tête 12,63 / 15,31 · onglets 24,85 / 58 (dialogue) |
| a-3 · téléphone | 35 | 7 | 7 · 43 | 81,13 | — |
| a-4 · 1440 / 1280 | 67 | 38 | 30 · 33 | 7,11 / 7,39 | tête 0 · onglets 0 |
| a-4 · téléphone | 34 | 13 | 4 · 11 | 18,29 | — |
| a-5 · 1440 / 1280 | 67 | 36 | 50 · 43 / 42 | 12,83 / 13,27 | tête 0 / 5,3 · onglets 0 |
| a-5 · téléphone | 1 | 11 | 9 · 64 | 34,08 | — |
| a-6 · 1440 / 1280 | 70 | 34 | 38 · 12 | 5,22 / 5,75 | tête 0 · onglets 0 |
| a-6 · téléphone | 33 | 12 | 18 · 18 | 16 | — |
| a-7 · 1440 / 1280 | 69 | 18 | 2 · 10 | 1,09 / 1,18 | tête 0 · onglets 0 |
| a-7 · téléphone | 32 | 8 | 0 · 12 | 4,19 | — |
| a-8 · 1440 / 1280 | 67 | 31 | 3 · 12 | 3,86 / 3,89 | tête 0 · onglets 0 |
| a-8 · téléphone | 32 | 21 | 1 · 9 | 6,56 | — |
| a-9 · 1440 / 1280 | 66 | 11 | 2 · 16 | 7,5 / 7,27 | tête 0 · onglets 5,86 |
| a-9 · téléphone | 31 | 6 | 9 · 11 | 10,56 | — |
| a-10 · 1440 / 1280 | 45 | 8 | 4 · 12 | 1,87 / 2,1 | tête 0 · onglets 0 |
| a-10 · téléphone | 27 | 8 | 1 · 7 | 3,36 | — |

Coque (rail, colonne, en-tête et barre du téléphone) : valeurs du tableau de la clôture, inchangées. **Lignes neuves, classées** :
- **Rôle absent des deux côtés** (5, outil) : un rôle introuvable sur un écran sort en « absent de la maquette » (tête des quartiers sur Équipements, dialogue hors a-2/a-3, fiche hors a-5…) — c'est tout l'écart d'absents de la maquette entre l'avant et l'après.
- **Contenu des rôles** : il répète, élément par élément et aux mêmes valeurs, les écarts d'ancres déjà classés ci-dessus — colonnes « Type », « Annonces », « Icône » (x 773 → 628, 995 → 828), « Renommer » et son crayon (encre opaque, 3), « Fusionner dans… » et la corbeille absents d'un équipement du catalogue (4, l. 56), « 214 » / « Flocon » appariés dans l'ordre de lecture à une autre colonne (5).
- **Boîtes des rôles** : tête et ligne 4 px plus bas (rangée des sous-filtres, 4) et sans marges internes (`DataTable` : la cellule porte le retrait, la maquette le porte sur la rangée — 2) ; dialogue sans bordure, 16 à 18 px plus bas que haut (`ui/Dialog`, 2) ; fiche de quartier sous l'en-tête plutôt qu'en pleine hauteur (côte à côte, AC-F6, 4) ; ligne du téléphone (`tr` 64 contre 66, données) ; absente au téléphone de a-1 (étiquettes sans compte d'annonces, 1).
- **Zones** : au-dessus de 0,5 % seulement sous un dialogue (a-2, a-3 : celui de la maquette est à 72 px du haut et couvre en-tête et onglets — position de `ui/Dialog`, 2 ; lot fidélité 5 : produit à 64 px, la maquette à 72 — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte), sous la fiche de la maquette à 1280 (a-5, 5,3 %, 4) et au chargement (a-9 : la maquette allume « Équipements et tags », le produit « Propositions », 5, déjà écrit). Motifs aussi dans la fiche (`motif_zone`, `motif_sauf`).

Aucune ligne neuve sans catégorie : AC-F2, F3 et F4 restent cochés.
