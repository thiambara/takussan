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
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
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
