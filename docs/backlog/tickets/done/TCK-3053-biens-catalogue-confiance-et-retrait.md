---
id: TCK-3053
title: "Console › Biens : lu par l'espace de la console (jamais « aucun bien » à qui n'a pas le droit), colonne et filtre « Confiance », fiche latérale, un seul « Retirer du site… » avec verrou, motif et agence prévenue, archivage motivé"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3050]
blocks: []
spec_refs:
  features:
    - "docs/features.md#11-gestion-des-biens"
    - "docs/features.md#29-administration--configuration"
tags: [front, back, console, super-admin, confiance, biens, verrou-plateforme, gestes, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin retrouve n'importe quel bien de n'importe quelle agence, voit d'un coup d'œil s'il est verrouillé, signalé, soupçonné de doublon ou à valider, et le **retire pour de bon** — verrou, motif, agence prévenue — sans sortir de la console ; un opérateur qui n'a pas le droit lit « Réservé », jamais une liste vide ([audit 11 § 2](../../../qa/audit-ux-2026-11/11-console-confiance.md#2-biens--super-adminproperties), chantier B ; décision 3a ; chantier F pour la page).

## Contrat de données

**Re-mesurer chaque affirmation de ce paragraphe avant d'implémenter** (relevé du 2026-12-03, par lecture) ; écrire ce qui différait dans les notes.

**Existant** : le relais `app/api/super-admin-properties/[[...path]]/route.ts` lit **`/api/properties`**, la route de l'espace agence (`properties.index`) : un `viewer` ou un `support` y reçoit **200, `meta.total = 0`** et la page conclut « Aucun bien à afficher » (fausse réponse ; 572 biens existent). « Dépublier » appelle `properties.unpublish` (**ni verrou, ni motif**) ; « Archiver » `properties.bulk-archive` (motif accepté, jamais demandé) ; « Supprimer » le `DELETE` du bien, sans motif. `platform_hold_at` n'est pas dans `ADMIN_PROPERTY_FIELDS`. Le masquage sous verrou (`PropertyModerationService::hold()`, privé, ADR-0043 § 4) n'est atteignable que par un élément de file (`admin.moderation.decide`).

**API (prescriptif)** — sous le préfixe `admin` (2FA des profils plateforme déjà exigée, ADR-0043 § 4), **sans geste déclaré** (`super_admin` seul, comme l'entrée de l'inventaire) :

- `GET /api/admin/properties` — filtres de la page d'aujourd'hui (`filter[search]` titre / référence / description, `filter[agency_id]`, `filter[status]`, `filter[type]`, `filter[public]`, publication) **plus** `filter[trust]=hold|reported|duplicate|pending_review` ; tri `-updated_at` par défaut, `price`, `published_at`, `updated_at` ; champs épars (`fields[properties]`) ; chaque ligne porte `trust: { platform_hold_at | null, open_reports: n, open_duplicates: n, pending_review: bool }` (une requête de comptes pour la page, pas une par bien).
- `GET /api/admin/properties/{id}` — la fiche : photos (≤ 8), prix, type, agence, ville, publié depuis, `trust`, `hold: {at, by: {id, name}, reason_code, reason} | null`, `history` (les 10 derniers événements du journal du bien : publication, dépublication, masquage, archivage, signalement reçu, décision de modération — `event` codé, `at`, `causer: {id, name} | null`), `moderation_key` (clé de dossier de [TCK-3050](TCK-3050-moderation-un-dossier-par-objet-api.md) si le bien a des sources ouvertes, sinon `null`), `public_slug` si public.
- `POST /api/admin/properties/{id}/withdraw` — `{ decision: hide|remove, reason_code, reason? }` (`reason` requis pour `other`, comme la modération) : pose le verrou par le **même** chemin que `hide`/`remove` de la modération (rendre `hold()` atteignable par un service, pas le dupliquer), ferme les signalements et soupçons ouverts du bien (la fermeture des soupçons est livrée par [TCK-3050](TCK-3050-moderation-un-dossier-par-objet-api.md) : la réutiliser, pas la réécrire), journalise, **prévient l'agence** par la même notification que la modération. Bien déjà verrouillé → **409 `moderation.platform_hold_exists`**.
- `POST /api/admin/properties/bulk-archive` — `{ ids (≤ 50), reason (requis, ≤ 500) }`, résultat par bien (`{id, ok, code}`), journal par bien.
- Le relais du front vise ces routes ; plus aucune lecture de `/api/properties` par la console.

**Gestes** : page `'super_admin'` (inventaire, entrée `biens`). `SuperAdminPropertiesTable` quitte la liste d'exceptions de la garde à cliquet de TCK-3037 : « Retirer du site… », « Archiver », les cases et la barre de lot passent par `<Geste geste="super_admin">`.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-biens&a=a` — écrans **« Catalogue »**, **« Fiche ouverte (bien signalé) »**, **« Retirer du site… »**, **« Bien verrouillé »**, **« Lot : 3 cochés, Archiver avec motif »**, **« Aucun résultat pour les filtres »**, **« Chargement »**, **« Niveau Support (réservé) »** ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée** ([README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes)).
- Filtres : Recherche · Agence · Statut · Type · Publication · **Confiance** (Verrou plateforme · Signalé · Doublon soupçonné · À valider) ; « 572 biens » ; « Effacer les filtres ».
- Table de 40 px : Bien (titre + référence) · Agence · Ville · Type · Prix · Statut · **Confiance** (pastilles « Verrou plateforme », « 2 signalements », « Doublon soupçonné », « À valider ») · Publié le · Mis à jour.
- **Fiche latérale de 420 px** au clic sur la ligne : photos, prix, agence, publié depuis, confiance, **Historique** ; « Voir sur le site ↗ » (nouvel onglet, si public) ; « Ouvrir le dossier de modération ↗ » (si `moderation_key`) ; **« Retirer du site… »** (unique geste de retrait).
- **« Retirer du site… »** : le dialogue de la modération — Masquer l'annonce (verrou) ou Supprimer l'annonce, motif codé, « Précision (facultative) » (requise pour « Autre motif »), rappel « Le bien repasse par la file de modération avant d'être remis en ligne. », l'agence prévenue.
- **Bien verrouillé** : « Masquée le 18 nov. par Mariama Diallo : « Annonce frauduleuse ». » ; pas de « Retirer du site… » ; le déverrouillage passe par la file (ADR-0043 § 4).
- **Lot** : « 3 biens sélectionnés · Tout désélectionner », « Archiver les 3 biens » → « Archiver 3 biens ? » avec motif requis et « Archiver retire les biens des listes, sans verrou : l'agence peut les rouvrir. Pour un retrait qui doit tenir, utilisez « Retirer du site… ». » ; résultat par bien.
- **États** : vide filtré (« Aucun bien ne correspond à ces filtres. » + le détail), chargement, erreur grise « momentanément indisponible · Réessayer », `support`/`viewer` : « Réservé ».
- **Téléphone** : lisible, non conçu — liste et fiche des écrans téléphone de la maquette.
- Vocabulaire : plus de « cross-tenant », « back-office », « Voir détail public » ; `<title>` « Biens · Console Takussan » ; le docblock de `page.tsx` qui dit « can assume `super_admin` » est corrigé (faux depuis ADR-0047). `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Comptes, biens, historique | ceux de l'API | donnée (ADR-0106 § 2) |
| Dialogue « Retirer du site… » sans choix d'issue | deux issues : Masquer l'annonce (défaut) · Supprimer l'annonce | **hors des trois exceptions d'ADR-0106 § 2** : rien ne se perd (« Supprimer » existe aujourd'hui) et l'issue `remove` de la modération est la seule suppression motivée ; à valider sur le rideau, comme l'exception de TCK-3038 |

**Tranché à la rédaction** :

- « Supprimer » (sans motif) et « Publier » / « Dépublier » quittent la console (décision 3a : ce sont des gestes de l'agence, ou un retrait sans trace) ; la suppression **reste possible** comme seconde issue de « Retirer du site… » (`remove` : verrou + suppression douce, motivée), comme dans la modération. Le lot perd « Dépublier ».
- « Ouvrir dans le back-office » (`/app/properties/<id>`) disparaît : la fiche latérale le remplace ; la sortie vers `/app` passe par le menu du compte (ADR-0142 § 8).

## Contraintes strictes (métier)

- **Non-fuite / le geste avant le lien** : `support` et `viewer` par URL, ou par une tuile de l'accueil → « Réservé », **aucune** requête vers `/api/properties` ni `/api/admin/properties`. La tuile « Biens publiés » de l'accueil ne leur est plus un lien (TCK-3038).
- Un retrait par la plateforme **tient** : verrou posé, motif journalisé, agence prévenue ; l'agence ne peut pas republier (422 `moderation.platform_hold`).
- **Pas de régression** (inventaire « à garder » de l'audit) : recherche (titre, référence, description) avec indicateur ; filtres Agence (au serveur), Statut, Type, Publication, `filter[public]=1` posé par la tuile « Biens publiés » (TCK-2087) ; compte des résultats ; colonnes Bien, Agence, Ville, Type (libellé du dictionnaire), Prix (« 1 722 579 F CFA /mois », triable), Statut, Publication et Mis à jour (triables, tri par défaut) ; « Voir sur le site » ; archivage en lot avec confirmation et refus par bien (TCK-2371) ; « 572 biens au total » ; pagination de 20 ; squelette, erreur, vide.

## Delta à produire

- [x] API : `Admin\PropertyCatalogController` (index, show), `Admin\PropertyWithdrawController`, archivage en lot ; service du verrou partagé avec la modération ; ressources ; tests. — vérifié le 2026-12-03 : routes `admin.properties.{index,show,bulk-archive,withdraw}` (`routes/api/admin.php:273-276`) ; `PropertyWithdrawController` → `PropertyModerationService::withdraw()` → `hold()` privé, le même que `hide`/`remove` de la modération (l. 179, 230, 283) ; `PropertyCatalogResource`, `PropertySheetResource` ; `AdminPropertyCatalogTest`, `AdminPropertyWithdrawTest`, `AdminPropertyBulkArchiveTest` : 15 verts.
- [x] Front : relais vers `/api/admin/properties` ; table refaite avec « Confiance » ; filtre ; fiche latérale ; dialogue « Retirer du site… » (`RetraitDuSiteDialog`, **propriété de ce ticket** ; il réutilise les motifs codés de `lib/moderation-reasons.ts`, pas les composants de TCK-3052) ; lot d'archivage motivé ; `<Geste>` ; retrait de `SuperAdminPropertiesTable` de la liste d'exceptions de TCK-3037. — vérifié le 2026-12-03 : relais `super-admin-properties/[[...path]]/route.ts:20` → `/admin/properties` (plus aucune lecture de `/api/properties` par la console) ; `biens/CatalogueDesBiens` (colonne « Confiance », `<Geste>` l. 108, 123, 235), filtre « Confiance » dans `SuperAdminPropertiesFilters.tsx`, `FicheDuBien`, `RetraitDuSiteDialog` (importe `lib/moderation-reasons`), `ArchivageDialog` (motif requis) ; `SuperAdminPropertiesTable.tsx` supprimé et sorti de `gestes-des-ecritures.test.ts` (l. 26) ; `properties-console`, `properties-reserve`, `gestes-des-ecritures` : 18 verts.
- [x] Références gelées de `console-biens` a=a et entrée dans `references/retenues.json`.

## Critères d'acceptation

- [x] AC1 — **Viewer** et **support** : `GET /api/admin/properties` → 403 ; la page rend « Réservé », **aucune** requête vers `/api/properties` ni `/api/admin/properties` (espion), jamais « Aucun bien à afficher ». Ablation : rebrancher le relais sur `/api/properties` → rouge (le test voit la requête partir).
- [x] AC2 — `filter[trust]=hold` ne rend que les biens à `platform_hold_at` non nul ; `trust.open_reports` vaut 2 pour un bien à deux signalements ouverts ; l'index d'une page de 20 fait un nombre de requêtes borné (test de comptage, indépendant de 20).
- [x] AC3 — `withdraw` `hide` : bien `rejected` + `private` + verrou posé, signalements et soupçons ouverts fermés, notification de l'agence envoyée (`Notification::fake()`), journal avec le motif ; l'agence tente `publish` → 422 `moderation.platform_hold`. Ablation : remplacer l'appel du verrou par `unpublish` → rouge.
- [x] AC4 — `withdraw` sur un bien déjà verrouillé → 409 `moderation.platform_hold_exists` ; `reason_code = other` sans `reason` → 422 ; `support` → 403.
- [x] AC5 — Front : le menu d'une ligne et la fiche n'offrent ni « Dépublier », ni « Publier », ni « Supprimer » seul, ni lien vers `/app` (assertion sur le DOM) ; « Retirer du site… » ouvre le dialogue à motif.
- [x] AC6 — Bien verrouillé : la fiche affiche la phrase du verrou (date, qui, motif traduit) et **pas** « Retirer du site… ».
- [x] AC7 — Lot : « Archiver les 3 biens » exige un motif ; un bien refusé est dit sous la table, les deux autres restent archivés.
- [x] AC8 — `filter[public]=1` (tuile « Biens publiés ») est lu et reflété dans le filtre « Publication » (non-régression TCK-2087).
- [x] AC9 — `<title>` « Biens · Console Takussan ».

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3053.json` : les huit écrans de l'approche a, persona (`super_admin` ; `support` pour « Réservé ») et route, état reproduit, rôles des composants de données (table, fiche, dialogue), zones identiques (coque), alias.
- [x] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, table et fiche ouverte côte à côte sans défilement horizontal du document (la table défile dans sa boîte au besoin) ; sous 1280, la fiche en panneau superposé ; à 1024 et 768, `scrollWidth − innerWidth = 0`. — Mesuré le 2026-12-04 : `/super-admin/properties`, fiche ouverte. À 1280, côte à côte : colonne de la table x 309 · 512 px (la table de 642 px défile dans sa boîte), fiche x 831 · 420 px ; `scrollWidth − innerWidth = 0`. À 1024 et 768, la fiche est un panneau `fixed` superposé à droite (x 604 et 348, 420 px), document 0.

## Tests attendus

API : `AdminPropertyCatalogTest` (accès par niveau, filtres, confiance, comptage de requêtes), `AdminPropertyWithdrawTest` (verrou, fermetures, notification, 409, 422), `AdminPropertyBulkArchiveTest`. Front : `properties-console.test.tsx` (table, confiance, fiche, verrou, retrait, lot), `properties-reserve.test.tsx` (AC1).

## Hors périmètre

- Une page d'aperçu de console pour un bien non public.
- Sélectionner « les 572 » au-delà de la page (le lot reste à la page, 50 au plus).
- Le déverrouillage hors de la file (ADR-0043 § 4 inchangé).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- API : `GET /api/admin/properties` (+ `trust`, filtre `filter[trust]`, sous-requêtes de compte : 2 requêtes quel que soit le nombre de lignes), `GET /{id}` (fiche : photos, verrou, historique, `moderation_key`, `public_slug`), `POST /{id}/withdraw` (`PropertyModerationService::withdraw` : verrou, fermeture des sources et des prises, journal `property.withdrawn`, agence prévenue ; 409 `moderation.platform_hold_exists`), `POST /bulk-archive` (résultat par bien). `super_admin` seul ; `updated_at` triable.
- Front : relais `super-admin-properties` → `/api/admin/properties` ; `components/admin/super/biens/` (catalogue, fiche, `RetraitDuSiteDialog`, `ArchivageDialog`, pastilles par `StatusBadge`) ; page serveur gardée (`garderPageDeConsole`), titre « Biens · Console Takussan » ; filtres « Publication » et « Confiance » ; `SuperAdminPropertiesTable` et les fonctions mortes de `lib/queries/super-admin.ts` retirées, cliquet des gestes 15 → 14.
- Tests : `AdminPropertyCatalogTest`, `AdminPropertyWithdrawTest`, `AdminPropertyBulkArchiveTest` ; `properties-console.test.tsx`, `properties-reserve.test.tsx` (reprend `biens-publies.tck-2087`).
- Ablations (rouge constaté, md5 restauré) : verrou → dépublication (AC3), sous-requête de compte (AC2), garde de page client et serveur (AC1), relais rebranché sur `/api/properties` (AC1), « Retirer du site… » sur un bien verrouillé (AC6), motif du lot (AC7), motif du retrait (AC5).
- Écarts : « Lever le verrou… » remplacé par une phrase (déverrouillage à la file, ADR-0043 § 4) ; pas de retrait en lot (geste par bien) ; motifs d'archivage composés dans le texte libre `reason` ; motif « abandonnée de longue date » (garde des délais promis) ; contrôle « Visibilité » remplacé par « Publication » (maquette) ; l'historique compose le journal existant et les signalements reçus.
- Fidélité : fiche `TCK-3053.json` écrite ; gel `console-biens` et AC-F2…F6 laissés à la session. ⚠ Le `next dev` du port 3001 sert un relais `super-admin-properties` périmé (réponse de `/api/properties`, sans `trust` : la page casse) alors que le fichier et `/api/admin/properties` sont justes — redémarrer `next dev` avant les captures.

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git.

Relevés neufs de tous les écrans, téléphone 390 × 844, bureau 1440 et 1280 (`--attente 2500`), contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`), sur l'arbre du 2026-12-04 après les corrections ci-dessous. Rapports et rideaux : `takussan-web/.fidelite/CONF3/TCK-3053/` (non versionné). Les états absents de la base ont été semés par AJOUT sous le verrou des semis, relevés pendant qu'il était tenu, puis annulés par un script éprouvé avant (compte des tables identique, sauf `activity_log` +10 : journal d'accès aux données personnelles écrit par la seule consultation des fiches, de cet agent et de l'agent voisin).

|---|---|---|---|---|---|---|
| a-0 Catalogue | 390 | 30 | 18 | 17 · 6 | 25,1 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-0 Catalogue | 1440 | 76 | 43 | 22 · 19 | 8,64 | rail 0,09, colonne 0,15 |
| a-0 Catalogue | 1280 | 76 | 41 | 22 · 18 | 9,15 | rail 0,09, colonne 0,15 |
| a-1 Fiche ouverte (bien signalé) | 390 | 0 | 10 | 4 · 56 | 27,92 | en-tête du téléphone 7,46 |
| a-1 Fiche ouverte (bien signalé) | 1440 | 77 | 33 | 6 · 15 | 12,74 | rail 0,09, colonne 0,04 |
| a-1 Fiche ouverte (bien signalé) | 1280 | 77 | 32 | 6 · 15 | 13,77 | rail 0,09, colonne 0,04 |
| a-2 Retirer du site… | 390 | 0 | 10 | 4 · 82 | 40,06 | en-tête du téléphone 36,27 |
| a-2 Retirer du site… | 1440 | 76 | 43 | 12 · 31 | 16,09 | rail 0,09, colonne 0,15 |
| a-2 Retirer du site… | 1280 | 76 | 42 | 12 · 31 | 16,61 | rail 0,09, colonne 0,15 |
| a-3 Bien verrouillé | 390 | 0 | 9 | 4 · 49 | 26,2 | en-tête du téléphone 7,46 |
| a-3 Bien verrouillé | 1440 | 77 | 26 | 9 · 17 | 10,63 | rail 0,09, colonne 0,04 |
| a-3 Bien verrouillé | 1280 | 77 | 25 | 9 · 17 | 11,21 | rail 0,09, colonne 0,04 |
| a-4 Lot : 3 cochés, Archiver avec motif | 390 | 30 | 23 | 12 · 10 | 25,25 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-4 Lot : 3 cochés, Archiver avec motif | 1440 | 65 | 58 | 19 · 21 | 18,87 | rail 0,09, colonne 0,04 |
| a-4 Lot : 3 cochés, Archiver avec motif | 1280 | 65 | 56 | 19 · 20 | 20,69 | rail 0,09, colonne 0,04 |
| a-5 Aucun résultat pour les filtres | 390 | 30 | 9 | 9 · 11 | 3,46 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-5 Aucun résultat pour les filtres | 1440 | 75 | 16 | 4 · 9 | 1,33 | rail 0,09, colonne 0,15 |
| a-5 Aucun résultat pour les filtres | 1280 | 75 | 16 | 4 · 9 | 1,28 | rail 0,09, colonne 0,15 |
| a-6 Chargement | 390 | 30 | 10 | 25 · 7 | 57,19 | en-tête du téléphone 0,01, barre d'onglets 0,45 |
| a-6 Chargement | 1440 | 76 | 12 | 5 · 9 | 9,61 | rail 0,09, colonne 0,15 |
| a-6 Chargement | 1280 | 76 | 12 | 5 · 9 | 8,44 | rail 0,09, colonne 0,15 |
| a-7 Niveau Support (réservé) | 390 | 27 | 9 | 0 · 5 | 3,21 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-7 Niveau Support (réservé) | 1440 | 45 | 9 | 3 · 6 | 1,84 | rail 0,27, colonne 3,34 |
| a-7 Niveau Support (réservé) | 1280 | 45 | 9 | 3 · 6 | 2,07 | rail 0,27, colonne 3,34 |

**Défauts corrigés**

- **Rappel du verrou** (a-2) : le gras couvre « l'agence ne peut plus la remettre en ligne, seule la plateforme le peut. », comme la maquette (clé `superAdmin.biens.retrait.verrou`, partagée avec la feuille du motif de TCK-3052).
- **Vide filtré** (a-5) : pictogramme `SearchX` 24 px, comme la maquette (`CatalogueDesBiens.tsx`).
- **Vide filtré, place de la carte** (a-5, 1440) — **résolu, lot fidélité 5** : la carte vide commençait 43 px trop bas (y 180 contre ≈ 137), parce que « Effacer les filtres » de la rangée passait à la ligne sous une rangée pleine, alors que la maquette ne le dessine pas et que l'état vide porte déjà le geste. Sous un filtre sans résultat, la rangée ne le montre plus (`sansEffacer`, `SuperAdminPropertiesFilters.tsx`) : carte à y 140, titre et icône à 3,6 px de la maquette, pixels 1,42 → 1,11 %. La liste (a-0) garde le bouton, inerte sans filtre (TCK-363) ; il tient sur la première rangée (x 1208).
- Relevés : a-1 et a-3 sur un bien signalé trois fois et un bien verrouillé semés ; a-4 relevé au téléphone sans perturbation — la maquette du téléphone n'y dessine que la liste, et les cases du lot n'existent qu'au bureau.

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates, photos et noms de la base de dev ; pastille « Service dégradé » du rail (santé du poste de dev). Une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* : `StatusBadge` 22/12 (maquette 20/11) et tête de `DataTable` 11/600 en capitales (maquette en phrase 12/500) — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte ; `Button` à liseré transparent (résolu, lot fidélité 5), rayon 8 contre 10 et corps 14 contre 15 ; chevrons et trait des `Select` ; titre d'`EmptyState` (résolu, lot fidélité 5) ; squelette générique d'`EtatDeLecture` ; voile et position de `ui/Dialog` (lot fidélité 5 : 64 px du haut, la maquette dessine 72 px — catégorie 4, décision de système (ADR-0142 « Le système avant la maquette de famille ») : une seule pastille, un seul en-tête, une seule position de dialogue ; la maquette de famille s'en écarte) ; et ce que tranche [ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md), « La coque gelée » : colonne et rail des pages réservées sans entrée allumée (TCK-3037), marge de 16 px du `main`, `PageHeader` masqué au téléphone, `DropdownMenu`, `PanneauDroit`, `PuceDeFiltre`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce`.
5. *Appariement de l'outil* : l'entrée « Radar » du rail (absente du produit) appariée à « Annonces » (absente de la maquette) ; titres longs appariés à la description.
4. *Choix assumés* : téléphone « lisible, non conçu » (l. 50) — la fiche du bien s'ouvre au téléphone en feuille « Fiche du bien » avec sa croix et son historique, là où la maquette garde la barre « ← Bien » de la coque : 7,46 % sur l'en-tête (a-1, a-3) ; « pas de retrait en lot », « Lever le verrou… » remplacé par une phrase, motif « abandonnée de longue date », « Publication » pour « Visibilité » (§ Livraison, « Écarts ») ; fiche en carte séparée avec sa tête et sa croix (§ Livraison).
5. *Maquette* : a-6 au téléphone, la maquette ne dessine pas de chargement (elle reprend la liste).

**Absents (AC-F3)** — chacun a son alias ou son motif (catégorie entre parenthèses). Absents du produit : « Radar » (5) ; « Toutes », « Tous », « Statut » et chevrons des filtres compacts (2) ; « Brouillon », « Masqué », « Vendu », « Bureau », « Studio », « À valider », « Verrou plateforme » et leurs cadenas (1, biens de dev) ; « Retirer du site… » dans la barre du lot (4, pas de retrait en lot) ; « Bien » et sa flèche au téléphone (4, l. 50) ; « Voir sur le site » et le cadenas ouvert d'a-3 (1, bien verrouillé semé sans adresse publique). Absents de la maquette : barre de navigation et entrées de la coque sous la feuille du téléphone, « Fiche du bien », « Fermer la fiche », « Historique », « Ouvrir le dossier de modération » (4, l. 50 et § Livraison) ; « Effacer les filtres », « Rechercher un bien », tri des colonnes (4, pas de régression, l. 69) ; types et statuts des biens de dev (1) ; « Annuler », « Fermer » et motifs du dialogue de retrait (2, `ui/Dialog` ; 1, motifs codés de `lib/moderation-reasons.ts`) ; « Cette page est réservée… » (2, page réservée).

**Zones (AC-F4)** — Zones au-dessus de 0,5 % : a-1 et a-3 téléphone, en-tête 7,46 — fiche en feuille au téléphone (4, l. 50) ; a-2 téléphone, en-tête 36,27 — voile de `ui/Dialog` (2) ; a-7 bureau, colonne 3,34 — page réservée (2, gel). Partout ailleurs : rail 0,09 à 0,27, colonne 0,04 à 0,15, en-tête du téléphone 0,01, onglets ≤ 0,45.

**AC-F** — AC-F2, AC-F3 et AC-F4 cochés. AC-F6 : inchangé (non coché, la fiche ouverte à 1280 n'a pas été balayée).
