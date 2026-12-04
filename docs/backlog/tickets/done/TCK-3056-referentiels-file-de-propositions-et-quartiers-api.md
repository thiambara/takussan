---
id: TCK-3056
title: "API des Référentiels : une seule file de propositions (équipements et quartiers) comptée, avec les annonces qui les ont saisies ; équipements avec usage et fusionnabilité ; quartiers avec état de la photo et du texte et leur fiche"
status: done
phase: P1
family: back
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: []
blocks: [TCK-3057]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
tags: [back, console, super-admin, confiance, referentiels, quartiers, equipements, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin sait **qu'une proposition attend** (un compte dans la colonne et sur l'accueil), la juge en voyant **l'annonce qui l'a saisie**, voit avant de renommer ou de supprimer un équipement **combien d'annonces l'utilisent** et s'il peut le fusionner, et repère d'un coup d'œil les quartiers **sans photo ou sans texte** ([audit 11 §§ 3-5](../../../qa/audit-ux-2026-11/11-console-confiance.md#3-référentiels--équipements-et-tags--super-admintags), chantier D ; décisions 12a, 4a, 5a).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture) ; écrire ce qui différait dans les notes.

**Existant** : `GET /api/tags` (`routes/api/tags.php`, **tout compte connecté**), écriture `abort_unless(isSuperAdmin())` (`TagController`) ; `admin.tags.proposals|approve|reject|rename|merge` (préfixe `admin/tags`, middleware `super-admin`) — la file d'équipements lit **tous** les `amenity` triés `-created_at` (re-mesurer le filtre de statut) ; `admin.geo.neighborhoods.*` (index, approve, reject, rename, merge, cover : suggestions, import, store, destroy) ; textes de lieu `routes/api/admin-places.php` (show, update, draft, publish, unpublish). `TagModeration::fusionner()` refuse une source hors `amenity`, une source qui porte autre chose que des biens (`tags.merge_source_invalid`) et **un équipement du catalogue** (`tags.catalog_merge_forbidden` : `tags:sync-catalog` le recréerait au déploiement) ; `TagCatalog::estUnEquipement()`. Les deux files (équipements, quartiers) sont paginées séparément ; aucune ne rend l'annonce source.

**Prescriptif** (toutes les routes sous `super-admin`, comme aujourd'hui) :

- **File unique** — `GET /api/admin/referentials/proposals` : propositions en attente d'équipements **et** de quartiers, `filter[kind]=amenity|neighborhood`, tri `oldest` (défaut) ; par ligne `{ kind, id, name, city: {id, name} | null, proposed_by: {id, name} | null, proposed_at, properties_count, similar: [{id, name}], sources: [{property_id, title, reference, agency: {id, name}}] (≤ 3), location: {lat, lng} | null }` (`location` : une adresse d'annonce du quartier proposé, pour la carte ; `null` pour un équipement) ; `meta.counts = {amenity, neighborhood, total}`. Une pagination **unique** sur l'union (une requête SQL d'union ou deux requêtes bornées fusionnées — pas deux pages juxtaposées).
- Les **décisions** restent sur leurs routes (`admin/tags/{tag}/…`, `admin/geo/neighborhoods/{n}/…`), inchangées.
- **Compte** : `meta.counts.total` est **le** compte de la pastille « Référentiels » et de la file `proposals` de l'accueil (TCK-3038) — un seul calcul partagé, exposé par une méthode publique. Si TCK-3038 est déjà fusionné, ce ticket y branche le calcul ; sinon TCK-3038 le lit à sa livraison.
- **Équipements et étiquettes** — `GET /api/admin/tags` : `filter[kind]=amenity|label` (`label` = étiquettes CRM des agences ; « Caractéristiques » n'existe plus), `filter[search]`, par ligne `{ id, name, slug, type, icon, color, status, properties_count, clients_count | null, in_catalog: bool, mergeable: bool, deletable: bool }` — `mergeable` et `deletable` calculés par **les mêmes règles** que `fusionner()` et `destroy` (une fonction, pas une copie) ; la console ne lit plus `/api/tags`.
- **Quartiers** — `GET /api/admin/geo/neighborhoods` (existant) rend en plus, pour un quartier approuvé, `photo: none|uploaded|commons` et `text: {fr: none|draft|published, en: none|draft|published}`, et accepte `filter[photo]=none`, `filter[text]=none` ; `meta.summary` par ville filtrée : `{neighborhoods, without_text, without_photo}` (« 48 quartiers à Dakar · 19 sans texte »).
- **Fiche de quartier** — `GET /api/admin/geo/neighborhoods/{id}` : identité, ville, compte d'annonces, photo (source, date), état des textes FR/EN, `latest_properties` (5 : titre, agence, référence), `public_path` (`/places/<ville>/<quartier>`).

**Tranché à la rédaction** — les URL de la console ne changent pas (l'inventaire livré par TCK-3035 range déjà Référentiels sur `/tags`, `/geo`, `/tags/proposals`, `/enums`) : la maquette dit `/super-admin/referentiels`, l'inventaire l'emporte (exception portée par TCK-3057). Côté API, la file unique prend un préfixe neuf (`admin/referentials`) parce qu'elle n'appartient ni aux tags ni à la géographie.

## Contraintes strictes (métier)

- `super_admin` seul : `support` et `viewer` reçoivent 403 sur chaque route neuve.
- Fusionnabilité dite = fusionnabilité réelle : pour tout tag du jeu de test, `mergeable == true` ⇔ `POST admin/tags/{tag}/merge` vers une cible valide réussit.
- **Pas de régression** : décisions des deux files (approuver, renommer — 100 ou 120 caractères —, fusionner dans un approuvé, refuser), « Proche de : … » (`similar`), photos (envoi, Commons, retrait), textes de lieu (brouillon, IA, publication, dépublication), réindexation des biens à la modification d'un type ou d'un statut (TCK-1098), suppression refusée en 409 si le tag sert ; `GET /api/tags` inchangé pour ses autres lecteurs (`/app`, formulaires).

## Delta à produire

- [x] `Admin\ReferentialProposalController` + service d'union ; `Admin\TagCatalogController@index` (ou extension de `TagModerationAdminController`) ; extension de l'index et `show` des quartiers ; règles `mergeable`/`deletable` extraites de `TagModeration` ; ressources ; tests.
- [x] Le compte partagé branché sur l'accueil (TCK-3038) et la colonne. — vérifié le 2026-12-03 : `ConsoleHome/Queues/ProposalsQueue.php` appelle `ReferentialProposals::compter()`, comme `meta.counts` de `ReferentialProposalController.php:26` ; la colonne lit la file `proposals` du cache de l'accueil (`donnees-de-la-coque.ts`, `COMPTE_DE_L_ACCUEIL.referentiels`) et la page aussi (`PageDesReferentiels.tsx:23`) ; `ConsoleHomeQueuesTest::test_propositions_quartiers_et_equipements` vert.

## Critères d'acceptation

- [x] AC1 — Jeu : 3 équipements proposés (5, 2, 9 jours) et 2 quartiers proposés (1, 12 jours) → la file rend 5 lignes dans l'ordre 12, 9, 5, 2, 1 jours, `meta.counts = {amenity: 3, neighborhood: 2, total: 5}` ; `filter[kind]=neighborhood` rend 2 lignes. Avec 25 propositions, la page 2 commence à la 21ᵉ plus ancienne de l'union.
- [x] AC2 — Une proposition saisie par l'annonce « Studio Mermoz » rend cette annonce dans `sources` (titre, référence, agence) ; un quartier proposé rend `location`.
- [x] AC3 — `mergeable` : faux pour « Climatisation » (catalogue), faux pour une étiquette CRM, vrai pour « Clim » (proposé, hors catalogue) ; l'appel de fusion confirme chacun. Ablation : rendre `mergeable = true` en dur → le test de concordance rougit.
- [x] AC4 — `filter[kind]=label` ne rend que les étiquettes CRM ; `filter[kind]=amenity` aucune.
- [x] AC5 — Quartiers : `filter[text]=none` exclut un quartier à texte FR publié ; `meta.summary.without_text` compte la ville entière, pas la page.
- [x] AC6 — Fiche : `latest_properties` a 5 entrées au plus, les plus récentes ; `public_path` vaut `/places/dakar/mermoz` sur le jeu.
- [x] AC7 — `support` et `viewer` : 403 sur `admin/referentials/proposals`, `admin/tags`, `admin/geo/neighborhoods/{id}`.

## Tests attendus

`ReferentialProposalsTest` (union, tri, pagination, comptes, sources), `AdminTagCatalogTest` (filtres, drapeaux, concordance avec la fusion), `GeoNeighborhoodAdminIndexTest` étendu (photo, texte, résumé), `GeoNeighborhoodAdminShowTest`, accès par niveau.

## Hors périmètre

- L'écran (TCK-3057).
- Un motif de refus d'une proposition ; prévenir l'agence qui l'a saisie.
- Rendre éditables les valeurs métier (retiré par TCK-1055 à 1057).

## Notes d'implémentation

Re-mesuré le 2026-12-03, ce qui différait du contrat :

- `admin.tags.proposals` ne filtre aucun statut : il rend tous les `amenity`, et c'est le front qui passe `filter[status]=pending`. La file unique, elle, ne lit que les propositions `pending` (ni refus, ni fusionnés, ni étiquette CRM).
- Les routes `admin/tags` et `admin/geo` vivent dans `routes/api/tags.php` et `routes/api/geo.php`, pas dans `admin.php` : les ajouts y sont faits. La file unique a son propre fichier, `routes/api/admin-referentials.php`. `admin.php` n'est pas touché.
- `TagType` a quatre cas. `filter[kind]=amenity` prend `amenity` et `feature` (l'ancien nom, converti par `tags:sync-catalog`) ; `label` prend `crm` et `label` (encore admis à la création par `StoreTagRequest`). Chaque type tombe dans un seul genre. En base de dev : 35 `amenity` et 5 `crm`.
- « Sans texte » (`filter[text]=none`, `summary.without_text`) veut dire aucun texte **FR**, ni brouillon ni publié : c'est l'état `none` de `text.fr`. Un brouillon FR n'est donc pas compté « sans texte ».
- Photo : la provenance `upload` devient `uploaded`, et `wikimedia` devient `commons`.
- `GeoNeighborhoodAdminIndexTest` n'existait pas : il a été créé.
- TCK-3038 est encore en `todo` : `ReferentialProposals::compter()` est la méthode publique qu'il lira, et rien n'est branché sur l'accueil. La pastille de la colonne est du front (TCK-3057).

## Livraison

- **File unique** : `GET /api/admin/referentials/proposals`. Elle passe par `App\Services\Referentials\ReferentialProposals`, qui fait une union SQL triée `created_at, kind, id`, 20 par page. Chaque ligne rend `sources` (3 au plus, celles de l'auteur d'abord), `similar` et `location`. `meta.counts` vient de `compter()`, la méthode publique que TCK-3038 lira, et ne suit pas `filter[kind]`.
- **Équipements et étiquettes** : `GET /api/admin/tags` (`TagCatalogAdminController`), avec `filter[kind|status|search]`. `mergeable` vient de `TagModeration::refusDeFusion()`, la règle que `fusionner()` appelle désormais. `deletable` vient de `TagModeration::supprimable()`, que `TagController::destroy` appelle (409 inchangé).
- **Quartiers** : l'index rend en plus `photo`, `text{fr,en}`, `filter[photo|text]=none` (ajoutés aux filtres déclarés, pas à leur place) et `meta.summary` pour la ville entière (`EtatEditorialDesQuartiers`). La nouvelle fiche `GET admin/geo/neighborhoods/{id}` rend `latest_properties` (5) et `public_path` (par `SlugPublicDeLieu`). `prochesApprouves` a été extrait dans `QuartiersProches`, que lisent l'index et la file.
- **Contrats** : tout est additif ; aucune page du front n'est touchée.
- **Tests (verts)** : `ReferentialProposalsTest` (7), `AdminTagCatalogTest` (5, concordance de `mergeable` et `deletable` avec la fusion et la suppression réelles), `GeoNeighborhoodAdminIndexTest` (3), `GeoNeighborhoodAdminShowTest` (2). `tests/Feature/Tags`, `tests/Feature/Geo` et `PlatformRoutesDefaultDenyTest` : 248 verts.
- **Ablations** :
  - `mergeable => true` en dur : la concordance rougit.
  - Garde `super-admin` et `authorize()` retirées toutes les deux : AC7 rougit. Une seule ne suffit pas : les deux gardes se doublent.
  - `sansTexte()` vidé : AC5 rougit.
- Hors du ticket et rouges sur l'arbre partagé : `ControllerInstantFormTest` (`AnnouncementController`) et `DateInventoryByValueTest` (`PlatformPayoutResource`), deux fichiers d'autres tickets.
