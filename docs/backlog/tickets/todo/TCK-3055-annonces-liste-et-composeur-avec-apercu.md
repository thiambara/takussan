---
id: TCK-3055
title: "Console › Annonces : table pleine largeur (état, public, période, fermée par, dupliquer, arrêter / relancer) et composeur en tiroir — Message · Sévérité · Public · Quand · Aperçu —, brouillon par défaut, fin proposée à 7 jours, confirmation qui répète le public et l'audience, une panne n'est pas une liste vide"
status: todo
phase: P1
family: front
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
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
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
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
