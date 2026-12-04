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
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 1280, table et fiche ouverte côte à côte sans défilement horizontal du document (la table défile dans sa boîte au besoin) ; sous 1280, la fiche en panneau superposé ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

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

### Fidélité (passe du 2026-12-03)

Relevés `releve` + `compare` contre les références gelées, avec `FIDELITE_BASE_MAQUETTES=http://localhost:3001`. La table donne le dernier relevé de chaque écran ; les écrans touchés par une correction ont été rejoués après elle. Les rapports sont dans `takussan-web/.fidelite/TCK-3053/`, avec le rideau de chaque écran dans son `cote-a-cote.png`.

| écran | appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels | zones de coque (%) |
|---|---|---|---|---|---|---|---|
| a-0 | 390 | 30 | 20 | 15 | 13 | 21,14 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 | 1440 | 60 | 58 | 23 | 26 | 9,91 | rail 0,09, colonne 0,44 |
| a-0 | 1280 | 60 | 56 | 23 | 25 | 9,51 | rail 0,09, colonne 0,44 |
| a-1 | 390 | 0 | 10 | 4 | 58 | 27,34 | en-tête du téléphone 7,44 |
| a-1 | 1440 | 60 | 43 | 13 | 85 | 12,56 | rail 0,09, colonne 0,44 |
| a-2 | 390 | 0 | 10 | 4 | 91 | 40,18 | en-tête du téléphone 35,79 |
| a-2 | 1440 | 60 | 58 | 13 | 102 | 76,68 | rail 97,82, colonne 98,19 |
| a-4 | 1440 | 60 | 57 | 25 | 27 | 81,19 | rail 97,82, colonne 98,19 |
| a-5 | 390 | 30 | 13 | 5 | 17 | 7,13 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-5 | 1440 | 60 | 30 | 5 | 10 | 1,67 | rail 0,09, colonne 0,44 |
| a-6 | 390 | 30 | 12 | 23 | 16 | 18,61 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 | 1440 | 60 | 27 | 6 | 13 | 8,59 | rail 0,09, colonne 0,44 |
| a-7 | 390 | 32 | 4 | 0 | 5 | 0,55 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-7 | 1440 | 43 | 11 | 3 | 7 | 1,84 | rail 0,27, colonne 3,54 |

**Corrections de cette passe**

- `biens/*.tsx` (`CatalogueDesBiens`, `FicheDuBien`, `ArchivageDialog`, `RetraitDuSiteDialog`, `pieces`) :
  - `text-xs` devient `text-[0.75rem]` et `text-sm` devient `text-ui` ;
  - `stroke-2` sur Archive, ArrowUpRight, Lock et SearchX.
- Les écrans a-0, a-1 et a-2 ont été rejoués après ces corrections.
- Références `console-biens` gelées pendant cette passe, sous verrou : 24 images, plus `gel.json`, `retenues.json` et JOURNAL.

**Écarts acceptés**

- Voile et bordure du dialogue : `bg-scrim/10 backdrop-blur-xs` au lieu de `bg-foreground/30`, et le liseré transparent de 1 px de `Button`, viennent des primitives partagées avec `/app` (ADR-0142 § 3). Écart accepté. C'est ce qui met les zones de coque à environ 98 % sous un dialogue.
- Encre douce (`text-encre-douce`, TCK-658) : écart accepté d'avance, non corrigé.
- Écarts de brique, signalés et non corrigés : `DataTable` compacte (corps 12,6, en-têtes 10,8, TCK-3037) ; `StatusBadge` (pastille 10,8/500 contre 11/600) ; `Button` `size=sm` (texte 12,6, rayon 9 contre 7,2) ; `Label` 12,6 ; chevrons des `Select` à 1,5 ; titre de `PanneauDroit` à 17 px contre 16. Au téléphone : `PageDeConsole` affiche un h1 absent de la maquette, et l'en-tête de détail de la coque (retour) s'en écarte de 5 à 10 % sur la zone.
- Pictogrammes : la portée `/app` passe les icônes Lucide à un trait de 1,5 dès md. Les icônes de la page sont forcées en `stroke-2`, selon le précédent ba4468bc6.
- Données : l'essentiel des absents vient de la base de dev (autres lignes, autres volumes que la maquette), non d'un élément manquant dans le code.
- Données de dev : aucun bien « signalé » (`filter[trust]=reported`) ni « en attente » (`hold`). a-1 est relevé sur la fiche du premier bien de la liste ; a-3 n'est pas relevé.
- a-2 (dialogue « Retirer du site ») : 76 % de pixels, dus au voile du dialogue, qui est un écart accepté.
- a-4 au téléphone (sélection de trois biens puis Archiver) : la perturbation ne trouve pas les cases à cocher au téléphone, où les lignes sont des cartes. Seul 1440 est relevé.
- Fiche au téléphone (a-1) : l'en-tête de détail de la coque s'écarte de 7,4 %, un écart de brique.

**AC-F**

- AC-F2 et AC-F3 : non cochés. a-3 n'a pas été relevé, et les écarts sont expliqués ci-dessus mais ne sont pas à zéro.
- AC-F4 : non coché, à cause du dialogue (voile accepté) et de l'en-tête de détail au téléphone. Ailleurs, le rail est à 0,09 et la colonne à 0,44.
- AC-F5 : coché.
- AC-F6 : non coché. `balayer` donne un débord de 0 à 768, 1024 et 1280 avec la table seule, mais la fiche ouverte à 1280 n'a pas été balayée.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 60 conformes · 58 écarts · 9,67 % (avant : 60 · 58 · 9,91 %) ; a-0 téléphone 30 conformes · 20 écarts · 21,15 % (avant : 30 · 20 · 21,14 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevé neuf de chaque écran après 3e87781ac, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`). Rapports et rideaux dans `takussan-web/.fidelite/TCK-3053/`. Les états absents de la base ont été semés par AJOUT, sous le verrou, relevés pendant qu'il était tenu, puis annulés (script d'annulation éprouvé avant : compte des tables identique avant et après). Les chargements sont relevés lecture retenue puis « Réessayer » (requête pendante), et non plus sur l'état d'erreur.

| Écran | Appareil | Conformes | Écarts | Absents (produit · maquette) | % px | Zones |
|---|---|---|---|---|---|---|
| a-0 Catalogue | 390 | 30 | 18 | 17 · 6 | 20,73 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 Catalogue | 1440 | 68 | 51 | 22 · 19 | 11,21 | rail 0,09, colonne 0,15 |
| a-0 Catalogue | 1280 | 68 | 49 | 22 · 18 | 11,02 | rail 0,09, colonne 0,15 |
| a-1 Fiche ouverte (bien signalé) | 390 | 0 | 10 | 4 · 56 | 27,92 | en-tête du téléphone 7,44 |
| a-1 Fiche ouverte (bien signalé) | 1440 | 68 | 41 | 7 · 15 | 14,54 | rail 0,09, colonne 0,15 |
| a-1 Fiche ouverte (bien signalé) | 1280 | 68 | 32 | 15 · 24 | 12,11 | rail 0,09, colonne 0,15 |
| a-2 Retirer du site… | 390 | 0 | 10 | 4 · 82 | 39,97 | en-tête du téléphone 36,25 |
| a-2 Retirer du site… | 1440 | 68 | 51 | 12 · 31 | 16,44 | rail 0,09, colonne 0,15 |
| a-2 Retirer du site… | 1280 | 68 | 50 | 12 · 31 | 16,74 | rail 0,09, colonne 0,15 |
| a-3 Bien verrouillé | 390 | 0 | 9 | 4 · 33 | 26,19 | en-tête du téléphone 7,44 |
| a-3 Bien verrouillé | 1440 | 68 | 34 | 10 · 16 | 11,63 | rail 0,09, colonne 0,15 |
| a-3 Bien verrouillé | 1280 | 67 | 29 | 15 · 23 | 9,68 | rail 0,09, colonne 0,15 |
| a-4 Lot : 3 cochés, Archiver avec motif | 390 | — | — | — | non relevé | |
| a-4 Lot : 3 cochés, Archiver avec motif | 1440 | 64 | 53 | 25 · 18 | 19,66 | rail 0,09, colonne 0,15 |
| a-4 Lot : 3 cochés, Archiver avec motif | 1280 | 64 | 51 | 25 · 18 | 21,44 | rail 0,09, colonne 0,15 |
| a-5 Aucun résultat pour les filtres | 390 | 30 | 9 | 9 · 11 | 5,91 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-5 Aucun résultat pour les filtres | 1440 | 68 | 23 | 4 · 9 | 1,53 | rail 0,09, colonne 0,15 |
| a-5 Aucun résultat pour les filtres | 1280 | 69 | 22 | 4 · 9 | 1,44 | rail 0,09, colonne 0,15 |
| a-6 Chargement | 390 | 30 | 10 | 25 · 7 | 51,68 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 Chargement | 1440 | 68 | 20 | 5 · 9 | 9,86 | rail 0,09, colonne 0,15 |
| a-6 Chargement | 1280 | 68 | 20 | 5 · 9 | 8,72 | rail 0,09, colonne 0,15 |
| a-7 Niveau Support (réservé) | 390 | 27 | 9 | 0 · 5 | 3,21 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-7 Niveau Support (réservé) | 1440 | 45 | 9 | 3 · 6 | 1,84 | rail 0,27, colonne 3,34 |
| a-7 Niveau Support (réservé) | 1280 | 45 | 9 | 3 · 6 | 2,07 | rail 0,27, colonne 3,34 |

**Défauts corrigés**

- Filtres : recherche 13,75 rem à la hauteur des sélecteurs ; agence en `AgencyCombobox compacte` ; libellés en graisse normale ; au téléphone, rangée défilante, « Confiance » en tête, sélecteurs à 36 px.
- Catalogue : compte sous les filtres au téléphone ; prix en une chaîne (« 350 000 F CFA/mois ») ; titre et référence sur une ligne ; colonnes à largeur fixe, lignes de 40 px ; dates « 2 nov. » dans l'année, l'année au-delà.
- Fiche ouverte (xl) : la table ne garde que bien, agence, prix et confiance, la référence se tait et le titre se tronque, au lieu de pousser « Confiance » hors de la boîte.
- Chargement : la table elle-même en squelette (cadre, tête, dix lignes de barres) au lieu de dix blocs pleins — a-6 bureau de 26,4 à 9,9 %.
- Fiche : routes a-1 et a-3 ramenées à `?bien=<id>` sans filtre de confiance, comme la maquette ; a-1 et a-3 relevés sur un bien signalé trois fois et un bien verrouillé semés.

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates et photos de la base de dev. C'est l'essentiel du % de pixels des listes ; une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* (signalées, non corrigées) : `StatusBadge` 22/12 (amendement d'ADR-0142) ; tête de `DataTable` 11/600 en capitales contre 12/500 ; `Button` à liseré transparent (marges 12,6 contre 10,8) ; chevrons et trait des `Select` ; squelette générique d'`EtatDeLecture`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce` (rgb 76,70,65).
5. *Appariement de l'outil* : l'entrée « Radar » du rail appariée à « Annonces » ; titres longs appariés au texte de la description.

**Coque, signalée sans correction** (agent de la coque) : largeur du titre et de la description de `PageHeader` (424 px contre 1 102) et description affichée au téléphone ; en-tête de détail du téléphone (5,4 à 7,6 % sur sa zone) ; voile de `ui/Dialog` (zones de coque à 16 à 99 % sous un dialogue) ; colonne du support et du lecteur (3,34 à 3,38 %, rail 4,69 pour le lecteur).

1. *Donnée* : la carte du téléphone n'a pas la vignette de 64 px — le catalogue de l'API ne sert pas de média (`PropertyCatalogResource`, hors de mes fichiers) : reste à faire côté API.
5. *Maquette* : a-6 au téléphone, la maquette ne dessine pas de chargement (elle reprend la liste) : 51,7 %.
- Fiche du bien en carte séparée avec sa tête « Fiche du bien » et sa croix, la maquette la soude à la table : la fermeture est nécessaire (choix de la Livraison).

**AC-F**

- AC-F2 et AC-F3 : non cochés — vignette du téléphone (API), a-4 non relevé au téléphone (la perturbation ne trouve pas « Archiver… » dans la barre du lot), fiche séparée. AC-F4 : non coché, rail 0,09 et colonne 0,15 tiennent hors support (colonne 3,34, coque) et hors en-tête de détail au téléphone (coque). AC-F6 : inchangé.

#### Passe 09b (2026-12-04) — la vignette du téléphone

**Décision de la session** : la vignette principale entre dans l'API du catalogue, en lecture seule. On la demande par `include=mainPhoto` (`AllowedInclude::custom`, lu par le contrôleur) et on la sert en `main_photo_url`, qui est la conversion `thumbnail` passée par `PublicPhotoUrl::upTo` (filigrane). Le contrôleur charge les photos de toute la page en une seule requête. Sans l'include, la clé est absente. Le téléphone l'affiche à 64 px (`size-16`, `rounded-lg`). La ligne est documentée dans `docs/spatie-query-builder.md`.

Les tests :
- PHP : `test_main_photo_is_served_on_include_without_a_query_per_row`. Il vérifie que la page fait le même nombre de requêtes avec 2 biens qu'avec 20, qu'un bien sans photo donne `null` et que la clé est absente sans l'include. Il était rouge avant la modification (400 sur l'include inconnu). L'ablation du chargement anticipé le remet au rouge (25 requêtes au lieu de 7).
- Front : `properties-console`, test « TCK-3053 — vignette de 64 px ».

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones (≤ 0,5 %) |
|---|---|---|---|---|---|
| console-biens a-0 · telephone | 30 | 18 | 17 · 6 | 22,43 | en-tête 0,01 · onglets 0,43 |
| console-biens a-0 · 1440 | 68 | 51 | 22 · 19 | 11,21 | rail 0,09 · colonne 0,15 |
| console-biens a-0 · 1280 | 68 | 49 | 22 · 18 | 11,02 | rail 0,09 · colonne 0,15 |

Au téléphone, la vignette est relevée à 64 × 64 des deux côtés (10 nœuds d'image côté produit, 12 côté maquette : ce sont les données de dev). Le reste des écarts est déjà expliqué plus haut : données, brique, choix de la `## Livraison`.

**AC-F** : inchangés. AC-F2 et AC-F3 ne sont pas à zéro (données de dev, a-4 non relevé au téléphone). AC-F4 : rail et colonne tiennent, la coque reste hors périmètre.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 51 → 43 écarts, 11,21 → 8,64 % ; a-0 · telephone : 18 → 18 écarts, 20,73 → 25,68 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : positions de la table du bureau et trait des icônes (51 → 43 écarts). Au téléphone, la page commence 20 px plus bas que la maquette (recherche à y 92 contre 72) : la marge du `main` de la coque (16 contre 12) et l'emplacement `actions` de `PageHeader` qui porte « 582 biens », masqué au téléphone mais laissé dans le flux avec sa marge `space-y-4` (`app/(super-admin)/super-admin/properties`, page) ; les pixels montent (20,73 → 25,68 %) parce que la liste du téléphone ne montre pas les mêmes biens (donnée). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (biens a-0) rail 0,09 %, colonne 0,15 % ; téléphone (biens a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3053-*`. Au téléphone, la recherche est désormais à y 76, comme la maquette (elle était à 92) : quand l'en-tête de page n'a aucune action visible, il sort du flux (ADR-0142, « La coque gelée »). La marge de 16 px du `main` est gardée, c'est la valeur de la majorité des maquettes. La colonne à 3,34 % de l'écran a-7 (niveau support) vient d'une page réservée sans entrée allumée : comportement accepté par TCK-3037.
