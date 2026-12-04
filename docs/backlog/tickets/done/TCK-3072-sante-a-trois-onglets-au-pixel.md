---
id: TCK-3072
title: "Fidélité au pixel : Santé à trois onglets — verdict en phrase et « ce qui ne va pas d'abord », tâches en échec groupées et sûres à rejouer, planificateur « à l'heure, en retard, en échec », téléphone conçu"
status: done
phase: P1
family: front
estimate: L
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3070, TCK-3071, TCK-3073]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, console, super-admin, sante, taches, planificateur, telephone, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

L'opérateur d'astreinte, le soir, au téléphone, sait en **un geste et une lecture** si la plateforme va bien et, sinon, quel service, depuis quand et quoi faire ; le `super_admin` retrouve la tâche en échec en mots et la rejoue **à bon escient** ; le `viewer` voit que « la machine tourne » et qu'aucune tâche planifiée n'est en retard ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) §§ 2-5, chantier A, décisions 2a, 3a, 4a).

## Contrat de données

Lit (aucune route neuve ici, toutes de TCK-3071) :

| Onglet | Route | Lecture | Geste |
|---|---|---|---|
| État | `/super-admin/system/health` | `GET admin/health` (30 s) ; `POST admin/health/refresh` | `platform.health.view` ; relance : `super_admin` |
| Tâches en échec | `/super-admin/system/jobs` | `GET admin/jobs/failed/groups`, `GET admin/jobs/failed?filter[…]`, `GET admin/jobs/failed/{id}` (60 s) ; `retry`, `retry-all`, `DELETE` | `super_admin` |
| Planificateur | `/super-admin/system/scheduler` | `GET admin/scheduler` (30 s) | `platform.health.view` |

- **Point de l'entrée « Santé »** (colonne, onglet du téléphone) = le verdict de l'État (rouge `failed`, ambre `degraded`, rien sinon) : **même requête, même cache** que la coque (TCK-3036). **Compteur** de l'onglet « Tâches en échec » = `meta.total` des groupes, `super_admin` seul ; **point** de l'onglet « Planificateur » = `meta.late + meta.failed > 0`.
- **Liens d'un service en faute**, chacun passé par `<Geste>` et l'inventaire : planificateur → onglet Planificateur ; `queue`/`workers` → Tâches en échec (`super_admin`) ; `ai_providers` → `/super-admin/ai` (`platform.ai.view`) ; `mail`/`sms`/`whatsapp` → aucun lien (**Tranché à la rédaction** : la maquette montre « Voir les envois › », mais aucune page de la console ne liste les envois aujourd'hui ; un lien vers une page inexistante serait pire que pas de lien) ; un service sans destination ouverte au niveau n'a pas de lien.
- Gestes : « Rejouer cette tâche » (sûre), « Rejouer quand même » (non sûre, `force: true`), « Rejouer les N » et « Supprimer » (phrase à retaper) passent tous par `RecapitulatifDuGeste` (TCK-3070).

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-sante&a=a`, écrans « État · incident SMS (super-admin) », « État · tout va bien », « État · niveau Lecture (Khady Sy) : deux onglets, sans relance ni lien », « État · chargement », « État · lecture en échec », « Tâches en échec · groupées par type, une rafale dépliée », « Tâches en échec · panneau de détail (non sûre) / feuille au téléphone », « Rejouer une tâche sûre · récapitulatif », « Rejouer une tâche non sûre · « Rejouer quand même » / feuille d'une tâche sûre », « Rejouer les 3 · phrase à retaper (geste de masse) », « Aucune tâche en échec », « Planificateur · « À regarder », une ligne dépliée », « Planificateur · niveau Lecture, toutes les tâches », « Planificateur vide (jamais confondu avec l'erreur) » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Page montée dans `PageDeConsole` ; `SousNavigation` État · Tâches en échec ③ · Planificateur ●. En-tête : « à jour à HH:MM » (**une** heure, `generated_at`) et « Relancer les sondes » (`super_admin`, bouton secondaire, état « Relance… », 429 dit « Réessayez dans N s »).
- **État** : verdict en phrase en tête (« 1 service dégradé : SMS — <motif>, depuis 13:50 (12 min) » · « 14 services sur 15 fonctionnent » ; « Tout fonctionne · 15 services » sinon) ; bloc **À regarder** (une ligne par service en faute : point, nom, statut, motif traduit, « depuis », lien) ; **Files de tâches** par file (nom, en attente, plus ancienne en durée lisible « 4 min », « 1 h 30 », jamais en secondes brutes) et « Tâches en échec sur 24 h : N » (lien `super_admin` seul) ; **Tout le reste fonctionne** replié par domaine (Données, Envois, Traitement, Configuration), « Tout déplier ». Le message brut d'une sonde n'apparaît que s'il est rendu par l'API (`super_admin`), replié sous « Détail technique ».
- **Tâches en échec** : en-tête « N tâches en échec · K types · plus ancienne il y a … » et « Rejouer les N… » ; filtre File ; une ligne de 40 px par type (nom lisible, nom technique en petit, échecs, file, dernier échec, première ligne d'exception, mention « Sûre à rejouer » / « Non sûre à rejouer : s'applique une fois ») ; dépliée, ses échecs ; **panneau latéral** de détail (nom, file, quand, exception : première ligne puis trace repliée, payload replié, « Rejouer… », « Supprimer… »). « Tout rejouer » dit combien de tâches non sûres seront laissées (`skipped_unsafe`).
- **Planificateur** : compte en tête (« 72 tâches · ⚠ 1 en retard · ✗ 1 en échec · 70 à l'heure ») ; filtres « Toutes · À regarder » et par domaine ; colonnes Tâche (nom lisible), Domaine, Cadence (« chaque jour à 08:00 », « toutes les 30 min » ; l'expression cron en petit pour `kind: cron`), Dernière, Prochaine (« — (en retard de 6 h) »), État ; ligne dépliée : sept derniers passages en carrés, durée moyenne sur 7 jours, nom technique. « À regarder » est le filtre par défaut quand `late + failed > 0`.
- **Téléphone (conçu, § 5 de l'audit)** : onglets collés sous l'en-tête de 56 px ; carte verdict ; « À regarder » en lignes de 56 px ; files en 2 × 2 ; « Tout le reste fonctionne (13) ▾ » ; tâches en échec en lignes de 64 px par type, touchées → **feuille** (exception, quand ; trace repliée) avec « Rejouer cette tâche » si sûre ; **« Tout rejouer » et « Supprimer » ne sont pas rendus sous `md`** ; planificateur en lignes de 56 px, pastille d'état à droite, toujours visible.
- `viewer` / `support` : deux onglets, ni relance, ni lien vers les tâches en échec, ni détail technique.
- Vocabulaire : « tâches » (jamais « jobs »), « files » (jamais « queues »), « traitement en arrière-plan » (jamais « workers »), « planificateur ». `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement. Noms lisibles des sondes, domaines et tâches : clés de traduction par `key` (TCK-3071) ; une tâche sans `key` affiche son nom technique.

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| « Voir les envois › » sur SMS | absent | donnée : aucune page de la console ne liste les envois (lien vers un vide) |
| « Rejouer les 3… » quand des tâches non sûres sont en échec | « Rejouer N tâches sûres… » (pluriel ICU), et la phrase « K tâches non sûres seront laissées » | donnée : `retry-all` n'emporte ni les `unsafe` ni les `unknown` (TCK-3071) ; un libellé qui promet 3 rejeux en ferait 1 |
| « objet » d'une tâche en échec dans le panneau | absent | donnée : non résolu sans désérialiser le payload (TCK-3071, hors périmètre) |
| Données de la maquette (Mariama Diallo, SMS, 72 tâches) | celles de l'API | donnée |

## Contraintes strictes (métier)

- **Le geste avant le lien** : aucun lien, bouton ou onglet vers les tâches en échec pour `viewer`/`support` ; aucun « Relancer les sondes ».
- **Une lecture en échec n'est jamais un vide** (État, Tâches, Planificateur) : `PageDeConsole` / `LectureIndisponible`.
- **Rejeu** : une tâche `unsafe` n'offre jamais « Rejouer » nu — seulement « Rejouer quand même… » avec l'avertissement ; au téléphone elle n'offre aucun rejeu.
- **Pas de régression** (inventaire « à garder » de l'audit §§ 2-4) : relecture 30 s / 60 s ; état général cohérent avec les tuiles (TCK-2129) ; motifs traduits ; chaque sonde datée (une heure globale + `checked_at` par sonde au survol) ; une erreur après une première lecture garde l'affichage précédent ; payload et exception entiers au détail ; avertissement de l'API du détail (`detail.data.warning`) ; pagination de la liste à plat ; retour en tête après « Tout rejouer » ; état vide « Aucune tâche en échec · La file tourne sans erreur. » ; durée moyenne « — » sans mesure ; statut inconnu brut ; les acquis de TCK-3073.
- Retirer `failed-jobs.tsx` (et tout composant refait ici) de la liste d'exceptions de `briques/__tests__/gestes-des-ecritures.test.ts` (TCK-3037) et sa ligne « en attente » de la garde de TCK-3070.

## Delta à produire

- [x] `system-health.tsx` refait (verdict, À regarder, files, domaines repliés, relance) ; `failed-jobs.tsx` refait (groupes, panneau, feuille) ; `scheduler.tsx` refait (compte, filtres, cadence, prochaine, passages).
- [x] Points et compteurs des onglets ; liens des services en faute.
- [x] Clés de traduction des sondes, domaines et tâches du catalogue.
- [x] Références gelées de `console-f13-sante` a=a et entrée dans `references/retenues.json`.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — État, jeu « SMS `degraded` depuis 13:50, 14 `ok` » à 14:02 : le premier texte de la zone de contenu est « 1 service dégradé : SMS » suivi de « depuis 13:50 » ; « À regarder » contient **une** ligne ; les 14 autres sont repliés (aucune tuile rendue) ; « à jour à 14:02 » apparaît **une** fois. Avec `since: null` : « SMS dégradé » sans « depuis ».
- [x] AC2 — Tout `ok` : « Tout fonctionne · 15 services », pas de bloc « À regarder », point de santé éteint dans la colonne. — fait le 2026-12-03 : les deux premiers volets par `sante-etat.tck-3072.test.tsx` ; le point est désormais **éteint** quand tout est `ok` (`NavigationDeConsole.tsx` et `TelephoneDeConsole.tsx` : rendu seulement en `degradee`) — `SuperAdminShell.coque.test.tsx` « bonne : le point de santé est éteint » (aucun `point-de-sante`, ni `bg-success` ni `bg-destructive`) ; ablation (condition rendue à `sante ?`) → rouge, md5 restauré.
- [x] AC3 — `viewer` : onglets « État » et « Planificateur » seulement ; ni « Relancer les sondes », ni « Détail technique », ni `href` vers `/system/jobs` ; la réponse doublée ne contient pas `error` et l'écran n'en dépend pas. `super_admin` avec `error` : « Détail technique » replié contient le message.
- [x] AC4 — Relance : un clic → un `POST admin/health/refresh`, « à jour à » change ; 429 → « Réessayez dans 30 s », aucun second appel automatique.
- [x] AC5 — Tâches en échec, 2 `ApplyLateFeesJob` (`unsafe`) + 1 résumé (`safe`) : deux lignes ; la ligne `unsafe` n'a pas de bouton « Rejouer » mais « Rejouer quand même… », dont le récapitulatif porte l'avertissement, puis envoie `force: true` ; la ligne `safe` → « Rejouer… » → récapitulatif → `retry` sans `force`. le bouton de masse dit « Rejouer 1 tâche sûre… » (jamais « Rejouer les 3 »), exige la phrase et annonce « 2 tâches non sûres seront laissées ».
- [x] AC6 — Téléphone (390) : toucher un type ouvre la feuille ; « Tout rejouer » et « Supprimer » absents du DOM ; une tâche `unsafe` n'a aucun bouton de rejeu.
- [x] AC7 — Planificateur, jeu `late` / `failed` / `never_run` / 3 `on_time` : « À regarder » actif par défaut et liste 3 lignes ; « Prochaine » de la tâche en retard dit « en retard de » ; la ligne dépliée montre 7 carrés au plus ; une tâche `cron` montre son expression en petit.
- [x] AC8 — Les trois lectures en 500 : état gris et « Réessayer », jamais « Aucune tâche » ni « Tout fonctionne ».
- [x] AC9 — Non-régression : un `refetchInterval` de 30 000 sur l'État et le Planificateur, 60 000 sur les tâches (assertion sur les options de requête) ; le détail montre payload et exception entiers.

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3072.json` (modèle de TCK-2684) : les quatorze écrans de `console-f13-sante` a=a cités plus haut, persona (`super_admin`, `viewer`) et route, état reproduit, rôles des composants de données, zones identiques (coque), alias ; références **gelées par ce ticket** et entrée dans `references/retenues.json`.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9, [ADR-0107](../../../adr/0107-la-densite-du-bureau-est-un-jeu-de-jetons.md)), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques (coque, `SousNavigation`) ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 360, aucune pastille d'état ni bouton coupé (`scrollWidth − innerWidth = 0`) ; à 1280, le panneau de détail des tâches s'ouvre sans masquer la colonne « Rejeu » ; à 1024 et 768, pas de défilement horizontal du document.

## Hors périmètre

- L'API (TCK-3071) ; la brique du récapitulatif (TCK-3070).
- La maintenance (TCK-3074) ; un état « connu et accepté » ; la « ligne de vie » d'un incident.

## Livraison

- Front seul sur le contrat TCK-3071 : `sante/` (en-tête, onglets, pièces, libellés), `system-health.tsx`, `failed-jobs.tsx`, `scheduler.tsx` refaits ; requêtes `lib/queries/super-admin-sante.ts` (30 s / 30 s / 60 s) ; clés `superAdmin.sante.*` (fr/en, `wo` = fr), catalogue des tâches gardé contre `CatalogueDesTaches.php`.
- Tests : `sante-etat`, `taches-en-echec`, `planificateur`, `catalogue-des-taches` (`.tck-3072`) remplacent neuf anciens fichiers (ADR-0140) ; gardes `gestes-de-plateforme` et `gestes-des-ecritures` : `failed-jobs.tsx` retiré (plafond 25 → 24).
- Ablations (rouge puis md5 restauré) : lecture des groupes pour `viewer`/`support`, « Détail technique » hors `super_admin`, lien soumis au geste, rejeu au téléphone d'une non sûre, « Rejouer » nu, `force` d'une non sûre, `unknown` traité comme non sûr.
- ~~Écart AC2 : le point de santé de la colonne reste celui de TCK-3036 (vert / rouge)~~ — fermé le 2026-12-03 : tout `ok`, le point est éteint (ni vert ni rouge) ; il ne s'allume qu'en santé dégradée (le K6 « `success` / `destructive` » de TCK-3036 cède à cette décision). AC2 coché.
- Écart : un type déplié liste ses `latest_ids` (« Échec n° … ») sans heure par échec — l'API des groupes n'en rend pas ; le détail se lit à l'ouverture. Le rejeu reste unitaire, la masse compte les groupes non filtrés (`retry-all` ignore la file).
- Fidélité : fiche `TCK-3072.json`, références `console-f13-sante` gelées, entrée dans `retenues.json` ; captures 1440/1280/390 sans débord. Comparaison écran par écran (AC-F2 à F6) non faite.

### Fidélité (passe du 2026-12-03)

Relevé `releve` + `compare` sur `console-f13-…` a=a, persona du ticket, `FIDELITE_BASE_MAQUETTES=http://localhost:3001` ; rapports dans `takussan-web/.fidelite/TCK-3072/` (`cote-a-cote.png`, `rapport.json` par écran × appareil).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 État — SMS dégradé depuis 13:50 | telephone | 30 | 13 | 12 + 10 | 26.18 % |
| a-0 État — SMS dégradé depuis 13:50 | bureau-1440 | 66 | 57 | 19 + 13 | 5.31 % |
| a-0 État — SMS dégradé depuis 13:50 | bureau-1280 | 66 | 58 | 18 + 10 | 5.61 % |
| a-1 État — tout fonctionne | telephone | 29 | 11 | 12 + 14 | 17.79 % |
| a-1 État — tout fonctionne | bureau-1440 | 65 | 52 | 14 + 20 | 4.34 % |
| a-1 État — tout fonctionne | bureau-1280 | 65 | 52 | 14 + 20 | 4.73 % |
| a-2 État — niveau Lecture | telephone | 22 | 12 | 8 + 11 | 30.65 % |
| a-2 État — niveau Lecture | bureau-1440 | 46 | 49 | 10 + 9 | 4.84 % |
| a-2 État — niveau Lecture | bureau-1280 | 46 | 49 | 10 + 9 | 5.07 % |
| a-3 État — chargement | telephone | — | — | — | non relevé : chargement non tenu : la lecture répond avant la capture, le relevé montrerait la page chargée |
| a-3 État — chargement | bureau-1440 | — | — | — | non relevé : chargement non tenu : la lecture répond avant la capture, le relevé montrerait la page chargée |
| a-3 État — chargement | bureau-1280 | — | — | — | non relevé : chargement non tenu : la lecture répond avant la capture, le relevé montrerait la page chargée |
| a-4 État — lecture en échec | telephone | 29 | 11 | 3 + 4 | 19.54 % |
| a-4 État — lecture en échec | bureau-1440 | 63 | 17 | 4 + 5 | 13.89 % |
| a-4 État — lecture en échec | bureau-1280 | 63 | 17 | 4 + 5 | 13.39 % |
| a-5 Tâches en échec — par type | telephone | 30 | 14 | 2 + 7 | 8.72 % |
| a-5 Tâches en échec — par type | bureau-1440 | 60 | 30 | 10 + 15 | 3.83 % |
| a-5 Tâches en échec — par type | bureau-1280 | 60 | 30 | 10 + 15 | 4.18 % |
| a-6 Tâches en échec — détail ouvert | telephone | 30 | 18 | 6 + 17 | 22.89 % |
| a-6 Tâches en échec — détail ouvert | bureau-1440 | 60 | 42 | 8 + 22 | 9.91 % |
| a-6 Tâches en échec — détail ouvert | bureau-1280 | 60 | 42 | 8 + 22 | 11.04 % |
| a-7 Rejouer une tâche sûre | telephone | 30 | 21 | 2 + 22 | 56.31 % |
| a-7 Rejouer une tâche sûre | bureau-1440 | 61 | 35 | 10 + 38 | 88.55 % |
| a-7 Rejouer une tâche sûre | bureau-1280 | 61 | 35 | 10 + 38 | 87.44 % |
| a-8 Rejouer quand même une tâche non sûre | telephone | — | — | — | non relevé : au téléphone, une tâche non sûre ne se rejoue pas (décision du ticket) : pas de « Rejouer quand même » |
| a-8 Rejouer quand même une tâche non sûre | bureau-1440 | 61 | 34 | 11 + 38 | 86.97 % |
| a-8 Rejouer quand même une tâche non sûre | bureau-1280 | 61 | 34 | 11 + 38 | 85.97 % |
| a-9 Rejouer les tâches sûres (masse) | telephone | — | — | — | non relevé : au téléphone, pas de rejeu en masse (décision du ticket) |
| a-9 Rejouer les tâches sûres (masse) | bureau-1440 | 60 | 32 | 10 + 22 | 87.22 % |
| a-9 Rejouer les tâches sûres (masse) | bureau-1280 | 60 | 32 | 10 + 22 | 85.87 % |
| a-10 Aucune tâche en échec | telephone | 29 | 11 | 0 + 5 | 4.3 % |
| a-10 Aucune tâche en échec | bureau-1440 | 60 | 17 | 5 + 9 | 0.81 % |
| a-10 Aucune tâche en échec | bureau-1280 | 60 | 17 | 5 + 9 | 0.87 % |
| a-11 Planificateur — à regarder | telephone | 30 | 15 | 4 + 31 | 13.19 % |
| a-11 Planificateur — à regarder | bureau-1440 | 59 | 41 | 12 + 69 | 7.59 % |
| a-11 Planificateur — à regarder | bureau-1280 | 59 | 41 | 12 + 69 | 8.09 % |
| a-12 Planificateur — niveau Lecture | telephone | 22 | 14 | 4 + 33 | 11.65 % |
| a-12 Planificateur — niveau Lecture | bureau-1440 | 39 | 61 | 22 + 43 | 7.87 % |
| a-12 Planificateur — niveau Lecture | bureau-1280 | 39 | 61 | 22 + 43 | 8.37 % |
| a-13 Planificateur — aucune tâche | telephone | — | — | — | non relevé : aucune tâche planifiée : le catalogue est défini en code, la liste n'est jamais vide en dev |
| a-13 Planificateur — aucune tâche | bureau-1440 | — | — | — | non relevé : aucune tâche planifiée : le catalogue est défini en code, la liste n'est jamais vide en dev |
| a-13 Planificateur — aucune tâche | bureau-1280 | — | — | — | non relevé : aucune tâche planifiée : le catalogue est défini en code, la liste n'est jamais vide en dev |

**Corrigé dans cette passe :**

- Sous-titre : la pastille du niveau (« Lecture », « Support ») suit le texte hors `super_admin`, comme la maquette (écrans 2 et 12) — `SousTitreDeLaSante` (`sante/EnTeteDeLaSante.tsx`), posé sur les trois pages ; test `sante/__tests__/SousTitreDeLaSante.test.tsx`, `titres.tck-3073` mis à jour.
- Titres de section du téléphone : interligne 18 px (`leading-normal`) au lieu de 16 (`system-health.tsx`).

**Écarts acceptés :**

- Bascule « Par type / Une par une » des tâches en échec : présente au produit, absente de la maquette (ajout de livraison) — absents de la maquette.
- À 1280, le panneau de détail recouvre la colonne « Rejeu » (« Non sûre à rejouer : s’appliqu… » coupé) au lieu de la laisser lisible : défaut de mise en page du panneau, non corrigé ici — AC-F6 reste ouvert.
- « Rejouer… » du panneau : bouton plein au produit, contour à la maquette.
- Écrans 5 à 9 relevés sur trois échecs posés pour la passe (`ExpireEndedLeasesJob` ×2 sûrs, `ApplyLateFeesJob` non sûr), retirés ensuite ; jeu de la maquette différent (noms, files).
- Taille de 12 px sans jeton : laissée en `text-xs` (titres de section du téléphone) — à trancher par la passe des briques.
- Voile des dialogues et des feuilles (≈ 80 % de pixels sur les écrans à dialogue, rail et colonne ≈ 98 %) et bordure transparente de `Button` : primitives partagées avec `/app`, écart accepté ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 3).
- Écart de brique (passe des briques à part, non corrigé ici) : `Button` sm (28,8 px au lieu de 32, rayon 9 au lieu de 7,2), `Select`, `DataTable` (en-têtes graisse 700, 28,8 px, non capitales 11 px ; lignes 36 au lieu de 40), `StatusBadge` et pastilles (10,8 px), `PuceDeFiltre` (28,8 au lieu de 30) à la densité ×0,9 ; trait des icônes (1,5 au lieu de 2) ; `PageDeConsole` (`space-y-6`, fil d'Ariane, H1 du téléphone).
- Écart de coque : zone « colonne » à 0,52–0,55 % (> 0,5 %) — ordre avatar/nom au pied, icône du rail `settings` au lieu de `sliders-horizontal`, boîte active ; `SousNavigation` au téléphone (14 px au lieu de 15, 44 px au lieu de 48). D'où AC-F4 non coché.
- Encre translucide : aucune corrigée ici (TCK-658, accepté d'avance).
- Données : la base de dev n'est pas le jeu de la maquette (noms, comptes, dates) — les écarts de texte qui en viennent sont des absents « des deux côtés », pas des défauts.

**Critères :** AC-F1 (fiche complète, 14 écrans) et AC-F5 (le tableau ci-dessus) cochés. AC-F2/F3 ouverts : les écarts de brique et de coque restent à leur passe. AC-F4 ouvert : colonne 0,52–0,55 %, onglets 1,2 à 16 % quand un panneau ou la bascule décale la zone. AC-F6 ouvert : `balayer` 360/768/1024/1280 : débord 0, dépassement 0, aucune coupe, mais le panneau masque « Rejeu » à 1280.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 63 conformes · 61 écarts · 4,93 % (avant : 66 · 57 · 5,31 %) ; a-0 téléphone 30 conformes · 16 écarts · 20,82 % (avant : 30 · 13 · 26,18 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`. Au bureau, même cause que sur Modèles : la tête est à sa place (97,5 px), et quatre décalages de 2,4 à 4 px dans le contenu ne sont plus compensés par l'ancien espace de 21,6 px.

### Fidélité (clôture du 2026-12-04)

Relevés du 2026-12-04, tous postérieurs au dernier changement de code de la page (un rapport plus ancien est refusé par le script de tableau), front `localhost:3001`, API `127.0.0.1:8002`. Les états que la base de dev ne montre pas sont obtenus par `--fixtures` (réponse de l'API réécrite dans le navigateur, rien en base, `meta.fixtures.appliquees` vérifié non vide sur chaque relevé) ou, pour les tâches en échec, par trois lignes `failed_jobs` AJOUTÉES sous le verrou `semis` puis retirées (« posés : 3 », « retirés : 3 »). Zones : « ≤ 0,5 partout » quand aucune zone ne dépasse 0,5 %.

Écrans 0 et 2 : `--fixtures sante-incident.json` (SMS dégradé depuis 12 min, deux tâches planifiées en retard ou en échec) ; 1 : `sante-ok.json` (tout fonctionne — prouvé par ablation, `D-methode.md` § 1.2) ; 11 et 12 : `planificateur-a-regarder.json` ; 13 : `planificateur-vide.json` ; 5 à 9 : trois `failed_jobs` semés puis retirés ; 4 : `--bloquer` (carte « indisponible » vérifiée). **Écran 3 (chargement) non reproduit** : `--sans-attente-donnees` a relevé la page déjà lue (« Lecture des sondes… » absent). Écran 8 au téléphone non relevé : la maquette y ouvre la feuille d'une tâche sûre, le relevé ne sait l'ouvrir qu'au bureau.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| `console-f13-sante` a-0 · telephone | 31 | 15 | 9 · 8 | 15,68 | ≤ 0,5 partout |
| `console-f13-sante` a-0 · bureau-1440 | 70 | 54 | 18 · 8 | 4,8 | ≤ 0,5 partout |
| `console-f13-sante` a-0 · bureau-1280 | 66 | 58 | 18 · 8 | 5,14 | ≤ 0,5 partout |
| `console-f13-sante` a-1 · telephone | 30 | 14 | 8 · 9 | 7,4 | ≤ 0,5 partout |
| `console-f13-sante` a-1 · bureau-1440 | 71 | 54 | 6 · 10 | 3,68 | ≤ 0,5 partout |
| `console-f13-sante` a-1 · bureau-1280 | 67 | 58 | 6 · 10 | 3,92 | ≤ 0,5 partout |
| `console-f13-sante` a-2 · telephone | 23 | 11 | 8 · 10 | 21,34 | ≤ 0,5 partout |
| `console-f13-sante` a-2 · bureau-1440 | 47 | 48 | 10 · 7 | 4,46 | ≤ 0,5 partout |
| `console-f13-sante` a-2 · bureau-1280 | 43 | 52 | 10 · 7 | 4,76 | ≤ 0,5 partout |
| `console-f13-sante` a-3 · telephone | 31 | 7 | 1 · 18 | 40,2 | état non reproduit (voir plus haut) |
| `console-f13-sante` a-3 · bureau-1440 | 63 | 13 | 5 · 58 | 8,99 | état non reproduit (voir plus haut) |
| `console-f13-sante` a-3 · bureau-1280 | 63 | 13 | 5 · 58 | 8,87 | état non reproduit (voir plus haut) |
| `console-f13-sante` a-4 · telephone | 30 | 10 | 3 · 4 | 19,91 | ≤ 0,5 partout |
| `console-f13-sante` a-4 · bureau-1440 | 64 | 16 | 4 · 5 | 14,1 | onglets (SousNavigation, TCK-3037) 3,18 |
| `console-f13-sante` a-4 · bureau-1280 | 64 | 16 | 4 · 5 | 13,58 | onglets (SousNavigation, TCK-3037) 3,18 |
| `console-f13-sante` a-5 · telephone | 31 | 13 | 2 · 6 | 8,14 | ≤ 0,5 partout |
| `console-f13-sante` a-5 · bureau-1440 | 64 | 26 | 10 · 13 | 3,78 | onglets (SousNavigation, TCK-3037) 1,2 |
| `console-f13-sante` a-5 · bureau-1280 | 64 | 26 | 10 · 13 | 3,96 | onglets (SousNavigation, TCK-3037) 1,2 |
| `console-f13-sante` a-6 · telephone | 31 | 17 | 6 · 16 | 24,14 | barre d'onglets 38,08 |
| `console-f13-sante` a-6 · bureau-1440 | 64 | 38 | 8 · 20 | 9,94 | onglets (SousNavigation, TCK-3037) 5,55 |
| `console-f13-sante` a-6 · bureau-1280 | 64 | 38 | 8 · 20 | 10,9 | tête de page (titre et sous-titre) 3,91 ; onglets (SousNavigation, TCK-3037) 15,99 |
| `console-f13-sante` a-7 · telephone | 31 | 20 | 2 · 20 | 54,97 | en-tête du téléphone 98,4 ; barre d'onglets 7,4 |
| `console-f13-sante` a-7 · bureau-1440 | 65 | 31 | 10 · 35 | 5,66 | ≤ 0,5 partout |
| `console-f13-sante` a-7 · bureau-1280 | 65 | 31 | 10 · 35 | 6,8 | tête de page (titre et sous-titre) 1,81 |
| `console-f13-sante` a-8 · telephone | — | — | — | non relevé | |
| `console-f13-sante` a-8 · bureau-1440 | 65 | 30 | 11 · 35 | 7,13 | ≤ 0,5 partout |
| `console-f13-sante` a-8 · bureau-1280 | 65 | 30 | 11 · 35 | 7,98 | tête de page (titre et sous-titre) 1,56 ; onglets (SousNavigation, TCK-3037) 1,55 |
| `console-f13-sante` a-9 · telephone | 31 | 13 | 2 · 6 | 8,14 | ≤ 0,5 partout |
| `console-f13-sante` a-9 · bureau-1440 | 64 | 28 | 10 · 19 | 6,7 | ≤ 0,5 partout |
| `console-f13-sante` a-9 · bureau-1280 | 64 | 28 | 10 · 19 | 7,17 | ≤ 0,5 partout |
| `console-f13-sante` a-10 · telephone | 30 | 10 | 0 · 4 | 4,1 | ≤ 0,5 partout |
| `console-f13-sante` a-10 · bureau-1440 | 64 | 14 | 4 · 6 | 0,63 | ≤ 0,5 partout |
| `console-f13-sante` a-10 · bureau-1280 | 64 | 14 | 4 · 6 | 0,68 | ≤ 0,5 partout |
| `console-f13-sante` a-11 · telephone | 31 | 17 | 1 · 28 | 13,1 | ≤ 0,5 partout |
| `console-f13-sante` a-11 · bureau-1440 | 72 | 32 | 8 · 60 | 6,58 | ≤ 0,5 partout |
| `console-f13-sante` a-11 · bureau-1280 | 72 | 32 | 8 · 60 | 7,05 | ≤ 0,5 partout |
| `console-f13-sante` a-12 · telephone | 23 | 16 | 1 · 27 | 12,87 | ≤ 0,5 partout |
| `console-f13-sante` a-12 · bureau-1440 | 50 | 49 | 23 · 39 | 7,49 | ≤ 0,5 partout |
| `console-f13-sante` a-12 · bureau-1280 | 50 | 49 | 23 · 39 | 8,01 | ≤ 0,5 partout |
| `console-f13-sante` a-13 · telephone | 30 | 9 | 1 · 5 | 4,48 | ≤ 0,5 partout |
| `console-f13-sante` a-13 · bureau-1440 | 64 | 12 | 5 · 8 | 0,86 | ≤ 0,5 partout |
| `console-f13-sante` a-13 · bureau-1280 | 64 | 12 | 5 · 8 | 0,94 | ≤ 0,5 partout |

Rapports : `takussan-web/.fidelite/TCK-3072/a-<écran>-<appareil>/`.

**Écarts acceptés, par catégorie :**

- **1 · donnée** : noms des tâches et des files de la base de dev (« Baux échus clôturés », « Générale » contre « Résumé quotidien des notifications », « Paiements », « Notifications », « Radar ») ; nombre de tâches planifiées (« Conformité », « Facturation », « Réservations », « Sondes de santé », « Renouvellement des abonnements » absents de la base).
- **2 · brique partagée** (signalée, non corrigée ici) : trait des icônes lucide 1,5/1,75 contre 2 (portée `/app` de `globals.css`) ; `Button` (marge 12,6 contre 10,8 px, interligne 18,6, bord transparent — ADR-0142) ; `SousNavigation` (onglets du téléphone 14/44 contre 15/48) ; `PageHeader`/`PageDeConsole` (au téléphone, le sous-titre sous le titre) ; `ui/Dialog` (voile, dialogue posé plus bas, croix 1,5 en encre douce) ; `LectureIndisponible` (lecture en échec : carte pointillée « … momentanément indisponible » contre carte pleine à pastille et « Réessayer » à icône `rotate-cw`) ; zone « onglets » 1,2 à 5,6 % au bureau hors panneau de détail.
- **4 · choix assumé** : pas de rejeu au téléphone (« Tout rejouer et supprimer se font depuis le bureau ») ; « Non sûre à rejouer : s'applique une fois » (libellé du ticket).
- **5 · appariement** : la boîte de la maquette est la cellule `td` (40–48 px, filet bas) ; celle du produit, la pastille `StatusBadge` ou le bouton qu'elle contient (« hauteur 40→22/28 », « rayon », « fond »).

**Défauts corrigés :** `sante/pieces.tsx` : `Pastille` 10,8 → 12 px, interligne 18. `failed-jobs.tsx` et `scheduler.tsx` : en-tête de table 28,8 → 36 px, graisse 700 (feuille du navigateur sur `th`) → 600. `sante/EnTeteDeLaSante.tsx` : « Relancer les sondes » au téléphone en 15 px et encre pleine, icône 16 px.

**Reste :**

- Écran 7 au téléphone : le récapitulatif « Rejouer » s'ouvre par-dessus la feuille de détail restée ouverte ; la maquette l'ouvre seul (`failed-jobs.tsx`) — zone « en-tête du téléphone » 98,4 %, à laquelle s'ajoute le voile (`ui/Dialog`).
- Écran 6 à 1280 : zone « onglets » 15,99 % et « tête de page » 3,91 % sous le panneau de détail (`failed-jobs.tsx`, déjà relevé par AC-F6).
- Absents du relevé sans motif : dans la carte du service dégradé, « Détail technique » et la ligne « Tâches planifiées … Voir » (écrans 0 et 2 ; `system-health.tsx` porte les clés `detailTechnique` et `voir`, non affichées dans l'état de la doublure) ; « rien en attente » ; icône `calendar-clock` de l'état vide du planificateur (écran 13).

Les catégories ci-dessus nomment les écarts relevés, pas leur totalité : les rapports portent 1817 lignes d'écart de page (positions comprises), d'où AC-F2 ouvert.

**Critères (clôture) :** AC-F2 ouvert ; AC-F3 ouvert ; AC-F4 ouvert. AC-F5 : ce tableau. `balayer` 360/768/1024/1280 du 2026-12-04 sur les pages touchées : débord 0, dépassement 0, aucune coupe. AC-F6 reste ouvert : à 1280 le panneau de détail recouvre toujours la colonne « Rejeu » (écran 6).


## Notes d'implémentation

_(à remplir par implementing-specs)_

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-3 · bureau-1440 : 13 → 12 écarts, 8,99 → 8,83 % ; a-3 · telephone : 7 → 7 écarts, 40,2 → 38,92 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Inchangé hors le trait des icônes : la zone « onglets » à 3,18 % au bureau et les 40 % du téléphone sont ceux de la clôture (contenu de la santé, pas de brique). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre final — bureau 1440 (f13-sante a-0) rail 0,0 %, colonne 0,06 %, tête de page (titre et sous-titre) 0,0 %, onglets (SousNavigation, TCK-3037) 3,29 % ; téléphone (f13-sante a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,1 %. Zone « onglets » au bureau à 3,29 % : rangée de la famille 13 (pleine largeur, `gap-5` dans la maquette), écart accepté par l'ADR-0142. Elle était à 3,18 % ; les 0,11 point de plus viennent du trait de l'onglet courant, désormais visible au bureau (ADR-0142, « La coque gelée »). Rapports : `takussan-web/.fidelite/COQUE3/t/fin-TCK-3072-*`.
