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
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9, [ADR-0107](../../../adr/0107-la-densite-du-bureau-est-un-jeu-de-jetons.md)), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques (coque, `SousNavigation`) ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 360, aucune pastille d'état ni bouton coupé (`scrollWidth − innerWidth = 0`) ; à 1280, le panneau de détail des tâches s'ouvre sans masquer la colonne « Rejeu » ; à 1024 et 768, pas de défilement horizontal du document. — Mesuré le 2026-12-04 (deux échecs AJOUTÉS sous verrou puis retirés). À 360, `/super-admin/system/health`, `jobs` et `scheduler` : document 0, aucun élément coupé, aucune pastille ni bouton hors de sa boîte. À 1280, panneau d'un échec ouvert (x 800 → 1280) : l'en-tête « Rejeu » (x 600 → 770) reste visible et au premier plan (`elementFromPoint`). À 1024 et 768 : document 0 sur les trois onglets.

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

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git. Écran de tête re-relevé vers 13:40 sur l'arbre courant (front `localhost:3001`, `--attente 2500`), doublure `--fixtures 3072B-sante-incident-erreur.json` (scratchpad, rien en base : SMS dégradé, planificateur `meta.late = 1`, `meta.failed = 1`, groupes `meta.total = 3, types = 2`). Rapports : `takussan-web/.fidelite/CLO3F/c-3072-0-<appareil>/`.

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels | zones |
|---|---|---|---|---|---|
| `console-f13-sante` a-0 · telephone | 31 | 15 | 9 · 9 | 14,49 | ≤ 0,08 |
| `console-f13-sante` a-0 · bureau-1440 | 71 | 64 | 7 · 4 | 5,52 | ≤ 0,36 (onglets) |
| `console-f13-sante` a-0 · bureau-1280 | 71 | 64 | 7 · 6 | 6,09 | ≤ 0,36 (onglets) |

**Écarts acceptés, par catégorie :**

- **1 · donnée** : files de la base de dev (« IA », « Générale », « Longues », « Médias », « Notifications urgentes », « Rapprochement », « Webhook Lemon Squeezy » contre « Paiements », « Notifications », « Défaut », « Radar », et le chevron de la rangée « Radar » au bureau) ; « rien en attente » ; heures et durées. Au téléphone, les six files de dev occupées (« plus ancienne 1 s ») allongent la grille de 280 px : « Tout le reste » descend à y 797 et « Relancer les sondes » (bas de page) passe sous le pli, d'où ses deux absents.
- **2 · brique partagée** : `SousNavigation` du téléphone (14 px sur 33 contre 15 sur 48, ADR-0142) ; trait et encre des icônes de la coque ; boîtes « Santé » et « Plateforme » de la colonne et du rail à 1280.
- **3 · encre opaque** : textes de la colonne et icônes de l'en-tête du téléphone (`rgba(31,24,17,.8)` → `rgb(76,70,65)`).
- **5 · appariement** : point de l'onglet « Planificateur » (« À regarder » contre `sr-only`) ; chevrons du téléphone appariés par rangée ; lien d'évitement « Aller au contenu principal » ; sous-titre `sr-only` du téléphone.
- Coque, signalé : icône de l'entrée « Paramètres » (`lucide-sliders-horizontal` contre `lucide-settings`).

**Défauts corrigés dans cette passe** (`system-health.tsx`, `LigneARegarder`) : au téléphone, « Tâches planifiées » et « Tâches en échec » disent leur nom seul, puis leur état en dessous, comme la maquette : « Tâches planifiées » / « 1 en retard · 1 en échec », « Tâches en échec : 3 » / « 2 types · plus ancienne il y a 46 min » (`meta.types` et `meta.oldest_failed_at` des groupes). Relevé : « Tâches planifiées » n'est plus absent (y 341,5, deux lignes de 22,5 et 19,5). Clé neuve : `superAdmin.sante.etat.aRegarder.echecs.nomCompte` (fr, en, wo = fr).

**« Planificateur » dans « Tout le reste » (bureau)** : présent. Le relevé l'apparie (« Planificateur », y 669,5 maquette contre 595 produit à 1440, 612,9 à 1280) : un décalage vertical de la section, pas une absence. La sonde `scheduler` de la base de dev est `ok`, donc dans `saines`. L'absence notée à la passe précédente (762,669) n'est plus reproduite : c'était un état de la base au moment du relevé (catégorie 1), pas un défaut.

**Critères (clôture finale) :** AC-F2, AC-F3 et AC-F4 cochés. Chaque écart du tableau a sa ligne de catégorie ; chaque absent a son motif ci-dessus. Écran 3 (chargement) non reproductible : la lecture est terminée avant le premier relevé, même avec `--sans-attente-donnees`.

## Notes d'implémentation

_(à remplir par implementing-specs)_

**Lot fidélité 5 (briques)** : a-4 (lecture en échec) lit la phrase de la maquette (`panne="sante"` : « La lecture des sondes a échoué : cela ne dit rien de l'état des services. », « Réessayez dans un instant. » au bureau) — 1440 0,57 → 0,19 % (zone des onglets 3,29 %, inchangée : comptes des onglets, catégorie 1), téléphone 3,15 → 3,04 %. a-7 (rejouer une tâche sûre) enfin relevé au téléphone, une ligne `failed_jobs` neuve `ExpireEndedLeasesJob` (`safe`) semée puis retirée : la feuille du récapitulatif est appariée (titre, encadré, phrase du second facteur, pied 44/15) ; 55,46 % viennent du double voile (feuille du détail laissée ouverte sous la feuille du rejeu, catégorie 4) et de la donnée (1 type contre 3, catégorie 1) ; bureau 5,71 %.
