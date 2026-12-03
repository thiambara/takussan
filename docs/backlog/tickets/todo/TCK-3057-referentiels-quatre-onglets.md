---
id: TCK-3057
title: "Console › Référentiels à quatre onglets : Équipements et tags (usage, fusion, étiquettes des agences à part) · Quartiers (photo et texte en colonnes, fiche de quartier) · Propositions (une seule file comptée, l'annonce source) · Valeurs métier (libellés du dictionnaire)"
status: todo
phase: P1
family: front
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-03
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

- [ ] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3057.json` : les onze écrans de l'approche a, persona (`super_admin` ; `support` pour « Réservé ») et route, état reproduit, rôles des composants de données (tables, fiche, dialogues, file), zones identiques (coque, en-tête et onglets), alias.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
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

### Fidélité (passe du 2026-12-03)

Relevés `releve` + `compare` contre les références gelées, avec `FIDELITE_BASE_MAQUETTES=http://localhost:3001`. La table donne le dernier relevé de chaque écran ; les écrans touchés par une correction ont été rejoués après elle. Les rapports sont dans `takussan-web/.fidelite/TCK-3057/`, avec le rideau de chaque écran dans son `cote-a-cote.png`.

| écran | appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels | zones de coque (%) |
|---|---|---|---|---|---|---|---|
| a-0 | 390 | 30 | 8 | 7 | 38 | 12,96 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 | 1440 | 62 | 58 | 33 | 53 | 6,09 | rail 0,09, colonne 0,44 |
| a-0 | 1280 | 62 | 58 | 33 | 53 | 6,43 | rail 0,09, colonne 0,44 |
| a-1 | 390 | 30 | 7 | 8 | 49 | 11,42 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-1 | 1440 | 62 | 35 | 4 | 21 | 2,8 | rail 0,09, colonne 0,44 |
| a-2 | 390 | 30 | 8 | 7 | 48 | 74,59 | en-tête du téléphone 97,89, barre d'onglets 98,06 |
| a-2 | 1440 | 62 | 63 | 33 | 58 | 96,38 | rail 97,82, colonne 98,06 |
| a-3 | 390 | 30 | 9 | 6 | 49 | 79,85 | en-tête du téléphone 97,89, barre d'onglets 98,07 |
| a-3 | 1440 | 62 | 64 | 33 | 55 | 97,29 | rail 97,82, colonne 98,06 |
| a-4 | 390 | 30 | 12 | 4 | 15 | 17,3 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-4 | 1440 | 62 | 39 | 28 | 32 | 9,22 | rail 0,09, colonne 0,44 |
| a-5 | 390 | 0 | 7 | 2 | 67 | 34,22 | en-tête du téléphone 9,9 |
| a-5 | 1440 | 62 | 37 | 47 | 45 | 14,51 | rail 0,09, colonne 0,44 |
| a-6 | 390 | 30 | 9 | 18 | 20 | 18,05 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 | 1440 | 62 | 29 | 38 | 9 | 5,26 | rail 0,09, colonne 0,44 |
| a-7 | 390 | 30 | 10 | 0 | 12 | 6,02 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-7 | 1440 | 60 | 27 | 2 | 5 | 1,12 | rail 0,09, colonne 0,44 |
| a-8 | 390 | 30 | 20 | 4 | 9 | 7,87 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-8 | 1440 | 62 | 36 | 3 | 7 | 3,76 | rail 0,09, colonne 0,44 |
| a-9 | 390 | 30 | 7 | 8 | 16 | 8,04 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-9 | 1440 | 60 | 17 | 2 | 15 | 7,95 | rail 0,09, colonne 0,44 |
| a-10 | 390 | 31 | 4 | 1 | 6 | 0,72 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-10 | 1440 | 43 | 10 | 4 | 8 | 1,87 | rail 0,27, colonne 3,54 |

**Corrections de cette passe**

- `admin-tags/TagsManager.tsx`, qui sert aussi aux onglets Équipements et Étiquettes :
  - sous-filtres, table et boutons à la taille de la maquette (`text-ui`, `text-[0.75rem]`) ;
  - `stroke-2` sur les icônes ;
  - champ de recherche à `15rem`, contre 216 px auparavant pour 240 dans la maquette.
- `referentiels/QuartiersDuReferentiel.tsx` : la table passe en `text-ui`, l'en-tête et le résumé en `text-[0.75rem]`, la loupe en `stroke-2`.
- `FileDePropositions.tsx` :
  - le mot proposé passe en `md:text-onglet` ;
  - les aides et les annonces passent en `text-[0.75rem]` ;
  - les quatre boutons de décision passent en `text-[0.75rem]`, et `Check` en `stroke-2`.
- `business-enums.tsx` : la liste des énumérations passe en `text-ui`. La table passe en `text-corps`, puis en `md:text-ui` à partir de md. L'en-tête et la notice passent en `text-[0.75rem]`.
- Données de dev : deux étiquettes ont été ajoutées le temps des relevés, puis retirées par le script d'annulation, qui a été joué. L'équipement fusionnable « Clim » a servi à a-2 et a-3 ; la proposition « Clim réversible » a servi à a-6.
- a-0 à 1440 : il ne reste qu'un écart de police, sur « Nouvel équipement » (le texte de `Button`, une brique).

**Écarts acceptés**

- Voile et bordure du dialogue : `bg-scrim/10 backdrop-blur-xs` au lieu de `bg-foreground/30`, et le liseré transparent de 1 px de `Button`, viennent des primitives partagées avec `/app` (ADR-0142 § 3). Écart accepté. C'est ce qui met les zones de coque à environ 98 % sous un dialogue.
- Encre douce (`text-encre-douce`, TCK-658) : écart accepté d'avance, non corrigé.
- Écarts de brique, signalés et non corrigés : `DataTable` compacte (corps 12,6, en-têtes 10,8, TCK-3037) ; `StatusBadge` (pastille 10,8/500 contre 11/600) ; `Button` `size=sm` (texte 12,6, rayon 9 contre 7,2) ; `Label` 12,6 ; chevrons des `Select` à 1,5 ; titre de `PanneauDroit` à 17 px contre 16. Au téléphone : `PageDeConsole` affiche un h1 absent de la maquette, et l'en-tête de détail de la coque (retour) s'en écarte de 5 à 10 % sur la zone.
- Pictogrammes : la portée `/app` passe les icônes Lucide à un trait de 1,5 dès md. Les icônes de la page sont forcées en `stroke-2`, selon le précédent ba4468bc6.
- Données : l'essentiel des absents vient de la base de dev (autres lignes, autres volumes que la maquette), non d'un élément manquant dans le code.
- Fiche de quartier : la colonne « Texte » et les statuts (« Publié », « Brouillon »), ainsi que le filtre « Texte : tous », ne s'affichent pas de la même façon que dans la maquette. Les pastilles « De Wikimedia » et « Aucune » sont des `StatusBadge` (brique).
- a-5 au téléphone (la fiche de Mermoz) : l'en-tête de détail de la coque s'écarte de 9,9 %.
- a-10 (support) : la colonne est à 3,54 % parce que la maquette affiche « Modération 99+ ». C'est la donnée de la coque.

**AC-F**

- AC-F2 et AC-F3 : non cochés, pour les écarts expliqués ci-dessus.
- AC-F4 : non coché, pour les dialogues (voile accepté), l'en-tête de détail du téléphone et la colonne du support. Ailleurs, rail 0,09 et colonne 0,44.
- AC-F5 : coché.
- AC-F6 : il était déjà coché. `balayer` le confirme : débord 0 à 768, 1024 et 1280 sur `/super-admin/tags` et `/super-admin/geo`.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 60 conformes · 57 écarts · 5,61 % (avant : 62 · 58 · 6,09 %) ; a-0 téléphone 30 conformes · 9 écarts · 12,77 % (avant : 30 · 8 · 12,96 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.
