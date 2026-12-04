---
id: TCK-3055
title: "Console › Annonces : table pleine largeur (état, public, période, fermée par, dupliquer, arrêter / relancer) et composeur en tiroir — Message · Sévérité · Public · Quand · Aperçu —, brouillon par défaut, fin proposée à 7 jours, confirmation qui répète le public et l'audience, une panne n'est pas une liste vide"
status: done
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3054]
blocks: []
spec_refs:
  features:
    - "docs/features.md#23-notifications"
tags: [front, console, super-admin, confiance, annonces, gestes, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le super-admin publie un bandeau au bon public, au bon moment, **en le voyant** tel qu'il s'affichera et en sachant combien de personnes le verront ; rien ne part à tout le monde, tout de suite et sans fin par défaut ; une panne de lecture ne lui fait pas croire qu'aucun bandeau n'est en diffusion ([audit 11 § 7](../../../qa/audit-ux-2026-11/11-console-confiance.md#7-annonces--super-adminannouncements), chantier C ; décisions 7a, 8a ; chantier F pour la page).

## Contrat de données

- Lit `GET /api/admin/announcements` (ressource de [TCK-3054](TCK-3054-annonces-public-audience-etats-api.md) : `state`, `dismissals_count`, `segment.audiences`, langues facultatives).
- Produit `POST /api/admin/announcements`, `PATCH …/{id}`, `POST …/{id}/deactivate` (« Arrêter »), `POST …/{id}/resume` (« Relancer »), `POST …/audience` (compte, anti-rebondi 400 ms, au changement du public).
- Code d'aujourd'hui : `announcements/page.tsx`, `components/admin/super/announcements.tsx` (`AnnouncementsConsole`, formulaire, `LocaleFields`, ciblage par rôle et par agence, `RoleTargeting`) ; `emptyForm()` pose aujourd'hui `isActive: true`, début = maintenant, aucune fin.
- **Gestes** : page `'super_admin'` (inventaire, entrée `annonces`). `announcements` quitte la liste d'exceptions de la garde à cliquet de TCK-3037 : « Nouvelle annonce », « Modifier », « Dupliquer », « Arrêter », « Relancer », « Programmer », « Publier maintenant… » passent par `<Geste geste="super_admin">`.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-annonces&a=a` — écrans **« Liste »**, **« Nouvelle annonce (brouillon vide) »**, **« Tiroir rempli, aperçu « Critique » »**, **« Confirmation avec l'audience »**, **« Annonce en diffusion, en modification »**, **« Chargement »**, **« Liste vide »**, **« Panne de lecture »**, **« Niveau Support (réservé) »** ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée** ([README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes)).
- **Table pleine largeur** : Titre · État (Brouillon · Programmée · En diffusion · Terminée · Arrêtée, depuis `state`) · Public · Période (« du … au … ») · **Fermée par** (`dismissals_count`) · Modifier · Dupliquer · Arrêter / Relancer ; ligne « Arrêtée » atténuée.
- **Tiroir de 560 px** (« Nouvelle annonce ») en blocs : **Message** (Titre · français « Ce que les gens doivent savoir, en une ligne », Texte · français « Une ou deux phrases, au plus 200 caractères », Titre et texte · anglais, **Wolof · facultatif** « Vide pendant la pause : le français s'affiche. ») · **Sévérité** · **Public** (Tous · Locataires · Clients · Propriétaires · Agents · Admins d'agence ; « Locataires : les personnes qui ont un bail actif. Ce n'est pas un rôle, c'est un critère. » ; Agences ; **Part progressive** « 50 % des comptes, toujours les mêmes. » / « Tout le public choisi. » ; le compte « N personnes verront le bandeau ») · **Quand** (Début : maintenant ; **Fin proposée à 7 jours**) · **Aperçu · tel qu'il s'affichera** (Bureau · en haut de l'application ; Téléphone ; « L'aperçu apparaît dès que le titre est écrit. »). Pied : « Programmer » (début futur) ou « Publier maintenant… », et l'enregistrement en brouillon.
- **Confirmation** de « Publier maintenant… » : répète le public et l'audience (« Locataires (bail actif) · toutes les agences · 100 % », « 3 412 personnes, jusqu'au 10 déc. »), « Le bandeau s'affiche à la prochaine page ouverte. Vous pourrez l'arrêter à tout moment. »
- **En diffusion, en modification** : notice gardée (« Cette annonce est en cours de diffusion : la correction s'applique immédiatement… »), bouton « Enregistrer la correction ».
- **« Dupliquer »** : ouvre le tiroir prérempli, en brouillon, sans dates.
- **États** : chargement ; vide « Aucune annonce. Les bandeaux que vous publiez apparaissent ici. Une nouvelle annonce part en brouillon. » ; **panne** grise « Lecture des annonces momentanément indisponible. Un bandeau est peut-être en diffusion : ce n'est pas une liste vide. » ; `support`/`viewer` : « Réservé ».
- **Téléphone** : lisible, non conçu — liste et composeur en une colonne des écrans téléphone de la maquette.
- Vocabulaire : « Annonces » (plus « in-app », « Broadcasts », « Rollout % », « Segment », « cross-tenant ») ; « Part progressive » ; la sévérité « Alerte » se dit comme dans la maquette. `<title>` « Annonces · Console Takussan ». `fr`/`en`/`wo` (`wo` = le français tel quel), vouvoiement.

**Ses propres exceptions** (ADR-0106 § 2) :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Rôles proposés : Propriétaires, Agents, Admins d'agence | **plus** « Prestataires » et « Super-admins », rangés après les autres | **hors des trois exceptions d'ADR-0106 § 2** : rien ne se perd (publics que l'API atteint aujourd'hui, inventaire « à garder » de l'audit) ; à valider sur le rideau, comme l'exception de TCK-3038 |
| Pastilles « proposé » sur Locataires / Clients | absentes | l'API les rend (TCK-3054) : la pastille ne disait que leur absence |
| « au plus 200 caractères » | aide et compteur ; la borne dure reste celle de l'API (4 000) | contrainte technique : une annonce existante plus longue reste modifiable |
| Comptes, titres, dates | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Par défaut : brouillon.** Le formulaire neuf n'est jamais « en diffusion » ; « Publier maintenant… » exige la confirmation ; la fin est proposée à J+7 (modifiable, effaçable).
- **Le public dit est le public servi** : la phrase de la confirmation est composée depuis le segment envoyé, et l'audience vient de `POST …/audience` (jamais d'un calcul du front).
- **Panne ≠ vide** : une erreur de lecture n'affiche jamais « Aucune annonce » ; un 403 tardif affiche « Réservé » (`PageDeConsole`).
- **Le geste avant le lien** : `support` et `viewer` par URL → « Réservé », aucune requête vers `admin/announcements` ; le composeur n'est jamais rendu à côté d'un refus (aujourd'hui il l'est).
- **Pas de régression** (inventaire « à garder » de l'audit) : trois langues de titre et message (FR, EN requis ; WO facultatif), champ fautif désigné ; Début et Fin ; quatre sévérités ; ciblage par agences (recherche, jetons retirables) ; part progressive ; « Publier » / « Enregistrer les modifications » ; les deux notices de diffusion ; chargement par pages ; « Désactiver » devient « Arrêter », et l'annonce arrêtée se relance sans passer par l'édition.

## Delta à produire

- [x] Page en `PageDeConsole` ; table refaite ; tiroir (blocs, aperçu du bandeau réutilisant le composant réel du bandeau, audience anti-rebondie) ; confirmation ; Dupliquer ; Arrêter / Relancer ; états ; `<Geste>` ; retrait d'`announcements` de la liste d'exceptions de TCK-3037.
- [x] Point « en diffusion » de l'entrée « Annonces » de la colonne (navigation proposée par l'audit : « Annonces ● » quand une annonce est `live`) : clé de compteur de l'inventaire, lue par le même cache que la liste, `super_admin` seul.
- [x] Dictionnaire : états, critères, part progressive, textes d'aide ; retrait des anglicismes.
- [x] Références gelées de `console-annonces` a=a et entrée dans `references/retenues.json`.

## Critères d'acceptation

- [x] AC1 — « Nouvelle annonce » puis titres et textes FR et EN remplis, rien d'autre → le seul envoi possible sans confirmation est un **brouillon** (`is_active: false`) ; « Publier maintenant… » ouvre la confirmation. Ablation : remettre `isActive: true` dans `emptyForm()` → rouge.
- [x] AC2 — La fin est préremplie à début + 7 jours ; l'effacer est possible et la confirmation dit alors « sans date de fin ».
- [x] AC3 — Bloc WO vide → la requête n'envoie ni `title.wo` ni `body.wo` (ou `null`) et l'API répond 201.
- [x] AC4 — Cocher « Locataires » → requête d'audience avec `segment.audiences: ["tenants"]` ; la confirmation affiche le compte rendu (« 3 412 personnes ») et la phrase du public. Le compte n'est **jamais** calculé au front (aucune requête d'audience → aucun chiffre).
- [x] AC5 — L'aperçu rend le **composant réel** du bandeau (celui de `components/announcements/GlobalAnnouncementBanner.tsx`, ou sa pièce de présentation extraite — re-mesurer) à la sévérité choisie, au bureau et au téléphone.
- [x] AC6 — Lecture en 500 → état gris « Lecture des annonces momentanément indisponible. … » ; **aucun** « Aucune annonce » ; le composeur n'est pas rendu.
- [x] AC7 — **Support** et **viewer** par URL → « Réservé », aucune requête vers `admin/announcements` (espion). Ablation : retirer la garde de page → rouge.
- [x] AC8 — « Arrêter » → état « Arrêtée », « Relancer » visible ; « Relancer » → « En diffusion » sans ouvrir le tiroir ; « Dupliquer » ouvre un brouillon prérempli sans dates.
- [x] AC9 — Colonne « Fermée par » = `dismissals_count`.
- [x] AC10 — `<title>` « Annonces · Console Takussan ».
- [x] AC11 — L'entrée « Annonces » de la colonne porte un point quand au moins une annonce est `live`, aucun sinon ; arrêter la dernière le retire.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3055.json` : les neuf écrans de l'approche a, persona (`super_admin` ; `support` pour « Réservé ») et route, état reproduit, rôles des composants de données (table, tiroir, aperçu, confirmation), zones identiques (coque), alias.
- [ ] AC-F2 — Zéro écart non expliqué à 390 × 844 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque, sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 1280, la table garde ses colonnes sans défilement horizontal du document, le tiroir ouvert la recouvre ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Tests attendus

`announcements-console.test.tsx` (brouillon par défaut, fin à 7 jours, WO facultatif, audience, confirmation, arrêter / relancer / dupliquer, panne, vide), `announcements-reserve.test.tsx` (AC7), test de l'aperçu (AC5).

## Hors périmètre

- L'API (TCK-3054).
- Une annonce par e-mail, SMS ou push.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- Page serveur gardée (`garderPageDeConsole`, `metaTitle`) ; `announcements.tsx` refait en `PageDeConsole` : table pleine largeur (état depuis `state`, public, période, « Fermée par » par `include=dismissalsCount`, Modifier · Dupliquer · Arrêter / Relancer), chargement par `<Skeleton>`, vide, panne grise (aucun « Nouvelle annonce » ni composeur à côté d'une panne ou d'un refus). Composeur en tiroir 560 px (`annonces/ComposeurDAnnonce.tsx` sur `PanneauDroit`) : brouillon par défaut, fin à J+7 effaçable, WO replié et jamais envoyé vide, public = critères (`audiences`) + rôles, agences cherchées au serveur, part progressive dite, audience `POST …/audience` anti-rebondie à 400 ms, aperçu collé au bas = `BandeauDAnnonce` (pièce extraite de `GlobalAnnouncementBanner`, table de couleurs inchangée).
- « Publier maintenant… » / « Programmer » enregistrent d'abord le brouillon, puis ouvrent `RecapitulatifDuGeste` (public composé depuis le segment envoyé, audience comptée AVEC `announcement_id`, « ≈ » quand `exact` est faux, « ce public » sans réponse) ; seul son verbe pose `is_active: true`. Pas de step-up sur ces routes : la brique l'aurait géré.
- Point vert « en diffusion » sur l'entrée « Annonces » (`useAnnoncesEnDiffusion`, patron du point de TCK-3061) sous `['super-admin','announcements']` : arrêter la dernière le retire. ⚠ Pas de filtre d'état à l'API : une page de 100 annonces actives est lue et `state === 'live'` compté.
- Tests : `announcements/__tests__/announcements-console.test.tsx` (18), `announcements-reserve.test.tsx` (3), `annonces/__tests__/formulaire.test.ts` (8), `apercu.test.tsx` (1). Absorbés et retirés : `AnnouncementsConsole.test.tsx`, `AdminPayoutsClient.pagination.tck-1751.test.tsx` (ne gardait plus que les annonces), le cas « annonce » de `gestes-refuses.p228-04`. `announcements.tsx` sort des exceptions de `gestes-des-ecritures` (14 → 13).
- Ablations rouges puis restaurées (md5) : `emptyForm` en diffusion (+ brouillon forcé retiré), garde de page, panne rendue en vide, composeur à côté d'une panne, clé du point hors du préfixe invalidé.
- Écarts assumés : EN reste requis (deux champs) ; fin effaçable ; aperçu à fond plein (composant réel) ; « Programmer » actif seulement pour un début à venir ; pastilles « proposé » absentes ; Prestataires et Super-admins ajoutés. Le point de la colonne n'est pas une clé `compteur` de l'inventaire (elle rend un chiffre) mais un point, comme « Annonceurs ».

### Fidélité (passe du 2026-12-03)

Relevés `releve` + `compare` contre les références gelées, avec `FIDELITE_BASE_MAQUETTES=http://localhost:3001`. La table donne le dernier relevé de chaque écran ; les écrans touchés par une correction ont été rejoués après elle. Les rapports sont dans `takussan-web/.fidelite/TCK-3055/`, avec le rideau de chaque écran dans son `cote-a-cote.png`.

| écran | appareil | conformes | écarts | absents du produit | absents de la maquette | % pixels | zones de coque (%) |
|---|---|---|---|---|---|---|---|
| a-0 | 390 | 29 | 10 | 6 | 23 | 15,54 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 | 1440 | 58 | 51 | 8 | 26 | 3,97 | rail 0,09, colonne 0,44 |
| a-0 | 1280 | 57 | 51 | 8 | 27 | 3,95 | rail 0,09, colonne 0,44 |
| a-1 | 390 | 29 | 10 | 6 | 73 | 23,55 | en-tête du téléphone 17,08, barre d'onglets 29,05 |
| a-1 | 1440 | 63 | 137 | 17 | 34 | 8,61 | rail 0,09, colonne 0,44 |
| a-1 | 1280 | 63 | 136 | 17 | 35 | 9,1 | rail 0,09, colonne 0,44 |
| a-2 | 390 | 0 | 14 | 4 | 85 | 24,05 | en-tête du téléphone 17,41 |
| a-2 | 1440 | 79 | 133 | 14 | 34 | 12,69 | rail 0,09, colonne 0,44 |
| a-2 | 1280 | 64 | 147 | 14 | 35 | 13,7 | rail 0,09, colonne 0,44 |
| a-3 | 390 | 0 | 14 | 4 | 105 | 47,2 | en-tête du téléphone 99,73 |
| a-3 | 1440 | 58 | 64 | 5 | 84 | 88,5 | rail 97,91, colonne 98,13 |
| a-3 | 1280 | 58 | 63 | 5 | 85 | 87,57 | rail 97,82, colonne 98,13 |
| a-4 | 390 | 29 | 12 | 4 | 69 | 23,5 | en-tête du téléphone 17,19, barre d'onglets 35,26 |
| a-4 | 1440 | 79 | 134 | 12 | 32 | 12,08 | rail 0,09, colonne 0,44 |
| a-4 | 1280 | 79 | 133 | 12 | 33 | 13 | rail 0,09, colonne 0,44 |
| a-5 | 390 | 29 | 4 | 12 | 12 | 35,28 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-5 | 1440 | 57 | 15 | 7 | 16 | 14,35 | rail 0,09, colonne 0,42 |
| a-5 | 1280 | 57 | 15 | 7 | 16 | 13,86 | rail 0,09, colonne 0,42 |
| a-6 | 390 | 29 | 9 | 1 | 9 | 12,34 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 | 1440 | 58 | 22 | 4 | 11 | 0,92 | rail 0,09, colonne 0,42 |
| a-6 | 1280 | 59 | 21 | 4 | 11 | 0,83 | rail 0,09, colonne 0,42 |
| a-7 | 390 | 29 | 8 | 5 | 8 | 9,13 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-7 | 1440 | 57 | 21 | 7 | 11 | 1,26 | rail 0,09, colonne 0,42 |
| a-7 | 1280 | 57 | 20 | 8 | 11 | 1,38 | rail 0,09, colonne 0,42 |
| a-8 | 390 | 29 | 5 | 2 | 7 | 0,55 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-8 | 1440 | 42 | 11 | 4 | 12 | 1,85 | rail 0,27, colonne 3,54 |
| a-8 | 1280 | 42 | 11 | 4 | 12 | 2,09 | rail 0,27, colonne 3,54 |

**Corrections de cette passe**

- `announcements.tsx` : les boutons Modifier, Arrêter et Relancer passent en `text-[0.75rem]`. `stroke-2` est appliqué aux icônes. Le titre de l'état vide passe en `text-action`. L'état d'erreur gagne l'icône `RotateCw` sur « Réessayer » ; elle était absente.
- `annonces/ComposeurDAnnonce.tsx` : les sous-titres et les aides passent en `text-[0.75rem]`, les `Label` en `text-ui`.
  - **Défaut réel corrigé** : à 390 px, les trois boutons du pied de brouillon étaient coupés. « Publier maintenant… » occupe maintenant toute la largeur, et « Enregistrer le brouillon » et « Programmer » se partagent la ligne du dessous.
  - L'aperçu n'est collant qu'à partir de md.

**Écarts acceptés**

- Voile et bordure du dialogue : `bg-scrim/10 backdrop-blur-xs` au lieu de `bg-foreground/30`, et le liseré transparent de 1 px de `Button`, viennent des primitives partagées avec `/app` (ADR-0142 § 3). Écart accepté. C'est ce qui met les zones de coque à environ 98 % sous un dialogue.
- Encre douce (`text-encre-douce`, TCK-658) : écart accepté d'avance, non corrigé.
- Écarts de brique, signalés et non corrigés : `DataTable` compacte (corps 12,6, en-têtes 10,8, TCK-3037) ; `StatusBadge` (pastille 10,8/500 contre 11/600) ; `Button` `size=sm` (texte 12,6, rayon 9 contre 7,2) ; `Label` 12,6 ; chevrons des `Select` à 1,5 ; titre de `PanneauDroit` à 17 px contre 16. Au téléphone : `PageDeConsole` affiche un h1 absent de la maquette, et l'en-tête de détail de la coque (retour) s'en écarte de 5 à 10 % sur la zone.
- Pictogrammes : la portée `/app` passe les icônes Lucide à un trait de 1,5 dès md. Les icônes de la page sont forcées en `stroke-2`, selon le précédent ba4468bc6.
- Données : l'essentiel des absents vient de la base de dev (autres lignes, autres volumes que la maquette), non d'un élément manquant dans le code.
- Sévérité : la maquette montre une pastille de texte (« Alerte », « Info »). Le produit montre un point de couleur.
- Au téléphone, la liste place « Nouvelle annonce » en haut, alors que la maquette la met dans une barre en bas.
- Le composeur au téléphone reprend le formulaire complet, alors que la maquette propose un composeur court. L'en-tête de la feuille se décale de 17 %.
- « Réessayer » mesure 44 px de haut (`Button` tactile, brique).

**AC-F**

- AC-F2 et AC-F3 : non cochés. Les écarts restants sont expliqués ci-dessus, mais ils ne sont pas à zéro.
- AC-F4 : non coché. Hors dialogue, à 1440 et 1280, les zones ne dépassent pas 0,44. En revanche, sur la feuille du composeur au téléphone, l'en-tête monte à 17 % et la barre d'onglets à 35 %, parce que la feuille recouvre la coque.
- AC-F5 : coché, la table ci-dessus en fait la preuve.
- AC-F6 : il était déjà coché. `balayer` le confirme : débord 0 à 768, 1024 et 1280.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 58 conformes · 51 écarts · 3,73 % (avant : 58 · 51 · 3,97 %) ; a-0 téléphone 29 conformes · 10 écarts · 15,98 % (avant : 29 · 10 · 15,54 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevé neuf de chaque écran après 3e87781ac, contre les références gelées (`FIDELITE_BASE_MAQUETTES=http://localhost:3001`). Rapports et rideaux dans `takussan-web/.fidelite/TCK-3055/`. Les états absents de la base ont été semés par AJOUT, sous le verrou, relevés pendant qu'il était tenu, puis annulés (script d'annulation éprouvé avant : compte des tables identique avant et après). Les chargements sont relevés lecture retenue puis « Réessayer » (requête pendante), et non plus sur l'état d'erreur.

| Écran | Appareil | Conformes | Écarts | Absents (produit · maquette) | % px | Zones |
|---|---|---|---|---|---|---|
| a-0 Liste | 390 | 29 | 13 | 3 · 24 | 10,06 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-0 Liste | 1440 | 62 | 47 | 8 · 17 | 3,82 | rail 0,09, colonne 0,15 |
| a-0 Liste | 1280 | 62 | 46 | 8 · 18 | 3,85 | rail 0,09, colonne 0,15 |
| a-1 Nouvelle annonce (brouillon vide) | 390 | 29 | 13 | 3 · 70 | 19,14 | en-tête du téléphone 16,43, barre d'onglets 13,41 |
| a-1 Nouvelle annonce (brouillon vide) | 1440 | 84 | 116 | 17 · 31 | 8,33 | rail 0,09, colonne 0,15 |
| a-1 Nouvelle annonce (brouillon vide) | 1280 | 84 | 115 | 17 · 32 | 8,86 | rail 0,09, colonne 0,15 |
| a-2 Tiroir rempli, aperçu « Critique » | 390 | 0 | 14 | 4 · 90 | 24,01 | en-tête du téléphone 16,76 |
| a-2 Tiroir rempli, aperçu « Critique » | 1440 | 83 | 129 | 14 · 31 | 12,49 | rail 0,09, colonne 0,15 |
| a-2 Tiroir rempli, aperçu « Critique » | 1280 | 83 | 128 | 14 · 32 | 13,54 | rail 0,09, colonne 0,15 |
| a-3 Confirmation avec l’audience | 390 | 0 | 14 | 4 · 103 | 47,18 | en-tête du téléphone 99,26 |
| a-3 Confirmation avec l’audience | 1440 | 62 | 60 | 5 · 74 | 18,61 | rail 0,09, colonne 0,15 |
| a-3 Confirmation avec l’audience | 1280 | 62 | 59 | 5 · 75 | 20,31 | rail 0,09, colonne 0,15 |
| a-4 Annonce en diffusion, en modification | 390 | 29 | 13 | 3 · 70 | 23,44 | en-tête du téléphone 16,32, barre d'onglets 35,26 |
| a-4 Annonce en diffusion, en modification | 1440 | 84 | 129 | 12 · 29 | 11,93 | rail 0,09, colonne 0,15 |
| a-4 Annonce en diffusion, en modification | 1280 | 84 | 128 | 12 · 30 | 12,91 | rail 0,09, colonne 0,15 |
| a-5 Chargement | 390 | 29 | 7 | 9 · 5 | 8,87 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-5 Chargement | 1440 | 62 | 13 | 4 · 10 | 5,77 | rail 0,09, colonne 0,13 |
| a-5 Chargement | 1280 | 62 | 13 | 4 · 10 | 5,45 | rail 0,09, colonne 0,13 |
| a-6 Liste vide | 390 | 29 | 9 | 1 · 5 | 4,08 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-6 Liste vide | 1440 | 65 | 15 | 4 · 10 | 0,2 | rail 0,09, colonne 0,13 |
| a-6 Liste vide | 1280 | 65 | 15 | 4 · 10 | 0,22 | rail 0,09, colonne 0,13 |
| a-7 Panne de lecture | 390 | 29 | 9 | 4 · 6 | 9,51 | en-tête du téléphone 0,01, barre d'onglets 0,43 |
| a-7 Panne de lecture | 1440 | 66 | 12 | 7 · 10 | 0,47 | rail 0,09, colonne 0,13 |
| a-7 Panne de lecture | 1280 | 66 | 12 | 7 · 10 | 0,53 | rail 0,09, colonne 0,13 |
| a-8 Niveau Support (réservé) | 390 | 25 | 9 | 2 · 7 | 3,26 | en-tête du téléphone 0,01, barre d'onglets 0 |
| a-8 Niveau Support (réservé) | 1440 | 44 | 9 | 4 · 11 | 1,85 | rail 0,27, colonne 3,34 |
| a-8 Niveau Support (réservé) | 1280 | 44 | 9 | 4 · 11 | 2,09 | rail 0,27, colonne 3,34 |

**Défauts corrigés**

- Téléphone : « Nouvelle annonce » descend en bas de l'écran, pleine largeur, au-dessus des onglets — un seul bouton, deux places ; une seule bordure par carte (la carte de `DataTable` ne double plus la sienne). a-0 téléphone de 14,8 à 10,1 %.
- Chargement relevé en lecture retenue : a-5 téléphone de 35,4 à 8,9 %, bureau de 14,4 à 5,8 %.

**Écarts acceptés, par catégorie**

1. *Donnée* : nombre de lignes (20 par page contre 8 à 13 dessinées), titres, agences, volumes, dates et photos de la base de dev. C'est l'essentiel du % de pixels des listes ; une zone de données n'est jamais ramenée à la maquette en changeant la base.
2. *Brique partagée* (signalées, non corrigées) : `StatusBadge` 22/12 (amendement d'ADR-0142) ; tête de `DataTable` 11/600 en capitales contre 12/500 ; `Button` à liseré transparent (marges 12,6 contre 10,8) ; chevrons et trait des `Select` ; squelette générique d'`EtatDeLecture`.
3. *Encre opaque* (TCK-658) : `foreground/80` et `/75` de la maquette rendus `text-encre-douce` (rgb 76,70,65).
5. *Appariement de l'outil* : l'entrée « Radar » du rail appariée à « Annonces » ; titres longs appariés au texte de la description.

**Coque, signalée sans correction** (agent de la coque) : largeur du titre et de la description de `PageHeader` (424 px contre 1 102) et description affichée au téléphone ; en-tête de détail du téléphone (5,4 à 7,6 % sur sa zone) ; voile de `ui/Dialog` (zones de coque à 16 à 99 % sous un dialogue) ; colonne du support et du lecteur (3,34 à 3,38 %, rail 4,69 pour le lecteur).

4. *Choix assumés* (Livraison) : gestes « Modifier · Dupliquer · Arrêter » sur la carte du téléphone.
- Dialogues et tiroir (a-1 à a-4) : leurs zones de coque viennent du voile de `ui/Dialog` (coque).

**AC-F**

- AC-F2 et AC-F3 : non cochés — composeur au téléphone (a-1 à a-4, 19 à 47 %) dominé par le voile et l'en-tête de la coque, non séparable. AC-F4 : non coché, rail 0,09 et colonne 0,13 à 0,15 tiennent hors support (a-8, colonne 3,34, coque) et hors dialogues (voile). AC-F6 : coché, inchangé.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (annonces a-0) rail 0,09 %, colonne 0,15 % ; téléphone (annonces a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,43 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3055-*`.
