---
id: TCK-3073
title: "Santé, tout de suite et sans API : plus de lien « Échecs 24 h » vers un refus, plus de « 0 » avant la lecture, planificateur qui montre l'état et les échecs d'abord, erreur jamais lue « aucune tâche », « Rejouer » confirmé (décision 4c)"
status: done
phase: P1
family: front
estimate: S
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037]
blocks: [TCK-3071, TCK-3072]
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, console, super-admin, sante, planificateur, geste-avant-le-lien, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Sans attendre l'API de TCK-3071 : le `viewer` et le `support` ne cliquent plus sur un chiffre qui mène à un refus et ne lisent plus un « 0 » qui cache une lecture refusée ; le `super_admin` ne rejoue plus une tâche d'un clic ; une tâche planifiée en échec se voit en tête, et une panne de lecture ne se lit plus « aucune tâche » ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md), décision 4 « a, **et c tout de suite** », et « Correctifs qui n'attendent pas de maquette »).

**Tranché à la rédaction** : 4c est un ticket à part, qui ne dépend pas de TCK-3071, pour que « tout de suite » le reste ; TCK-3072 en reprend ensuite les écrans au pixel.

## Contrat de données

Aucun endpoint neuf, aucune lecture neuve. **Re-mesurer** chaque ligne citée (relevé du 2026-12-03).

- `system-health.tsx:145-152` : la tuile « Échecs 24 h » est un lien vers `/super-admin/system/jobs` à tous les niveaux.
- `failed-jobs.tsx:135`, `:192` : « Jobs en échec » vaut `meta.total ?? 0` et se rend avant la lecture.
- `failed-jobs.tsx:165-174` : « Rejouer » (une tâche) part au clic.
- `scheduler.tsx:98-112` : l'état vide se rend dès que la requête n'est plus en chargement, **erreur comprise** ; colonnes Tâche, Dernier run, Statut, Durée moyenne ; tri par nom.

## Direction UX / Artistique

Pas de maquette propre (correctifs) ; les libellés et l'ordre suivent `?p=console-f13-sante&a=a` (écrans « Planificateur · niveau Lecture, toutes les tâches », « Planificateur vide (jamais confondu avec l'erreur) ») — **référence non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).

- **Tuile « Échecs 24 h »** → libellé « Tâches en échec sur 24 h » ; le nombre se lit à tous les niveaux, le **lien** passe par `<Geste geste="super_admin">` (décision 2a : « le `viewer` lit le nombre sans lien »).
- **Tâches en échec** : le chiffre n'est rendu qu'une fois la lecture réussie (squelette avant, rien en cas d'erreur — l'état « Réservé » ou l'état gris de `PageDeConsole` prend la place) ; « Rejouer » d'une tâche ouvre `ConfirmActionDialog` : « Rejouer cette tâche ? Elle repartira tout de suite dans la file <file>. » (TCK-3072 le remplace par le récapitulatif de TCK-3070). **Le dialogue lit déjà le refus 409 `failed_job.replay_unsafe`** que TCK-3071 introduira : il dit « Cette tâche n'est pas sûre à rejouer : elle s'applique une fois (argent, envoi). » et propose « Rejouer quand même », qui renvoie avec `{ "force": true }` ; tant que l'API ne rend pas ce code, la branche ne sert pas (TCK-3071 dépend de ce ticket pour que l'écran ne casse pas à sa fusion).
- **Planificateur (4c)** : colonnes Statut **en 2ᵉ position** (Tâche · Statut · Dernière exécution · Durée moyenne sur 7 jours) ; tri **échecs d'abord** (Échouée, En cours, Ignorée, Terminée, puis le nom) ; bascule « Toutes · En échec (N) » au-dessus de la table ; au téléphone, la pastille d'état à droite de la ligne, toujours visible (le nom tronqué avant elle). Une lecture en échec rend `LectureIndisponible` (« Lecture momentanément indisponible · Réessayer », TCK-3037), jamais « Aucune tâche… ».
- **Titres** : H1 « Santé » sur les trois routes (la `SousNavigation` de TCK-3037 dit l'onglet) ; `<title>` « Santé · Console Takussan », « Tâches en échec · Console Takussan », « Planificateur · Console Takussan » (`generateMetadata`) ; sous-titres repris des cartes de l'ancien index : État « État des dépendances — base, cache, stockage, envois — et files de tâches. », Tâches en échec « Ce qui a échoué, la trace complète, et le rejeu. », Planificateur « Tâches planifiées et dernières exécutions. » ; « Healthcheck », « Scheduler », « Jobs échoués », « Dernier run », « queues », « workers » disparaissent de ces trois pages.
- **Les phrases de l'ancien index** (`system/page.tsx`, redirigé par TCK-3035) survivent comme descriptions des entrées Santé, Maintenance et Paramètres dans « Aller à » (champ de description de l'inventaire s'il existe, à re-mesurer ; sinon dans le dictionnaire de « Aller à »).
- Textes au vouvoiement, `fr`/`en`/`wo` (`wo` = le texte français tel quel).

## Contraintes strictes (métier)

- **Le geste avant le lien** : aucun `href` vers `/super-admin/system/jobs` dans le DOM d'un `viewer` ou d'un `support`.
- **Pas de régression** : relecture 30 s de l'État et du Planificateur, 60 s des tâches en échec ; « Rejouer tout » et « Supprimer » gardent leur phrase à retaper ; statut inconnu affiché brut (`scheduler.tsx:22-27`) ; « — » sans durée (TCK-801) ; `/super-admin/system` redirige vers l'État, requête conservée (TCK-3035).

## Delta à produire

- [x] `system-health.tsx` : libellé et `<Geste>` sur le lien.
- [x] `failed-jobs.tsx` : chiffre après lecture ; « Rejouer » confirmé.
- [x] `scheduler.tsx` : ordre des colonnes, tri, bascule « En échec », état d'erreur, téléphone.
- [x] Titres, sous-titres, `generateMetadata` des trois pages ; descriptions de « Aller à ».
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — `viewer` et `support` sur `/super-admin/system/health` : « Tâches en échec sur 24 h » et son nombre sont rendus, **aucun** lien vers `/system/jobs` (`querySelector('a[href*="/system/jobs"]') === null`) ; `super_admin` : le lien est là. **Ablation** : retirer `<Geste>` → le cas `viewer` rougit.
- [x] AC2 — Lecture des tâches en échec en attente puis en 500 : aucun « 0 » n'est rendu à aucun instant (assertion avant et après la réponse doublée).
- [x] AC3 — « Rejouer » d'une tâche : premier clic → dialogue, **aucun** appel `POST …/retry` ; confirmer → un appel. Ablation : court-circuiter le dialogue → rouge. Double d'API qui rend 409 `failed_job.replay_unsafe` : la phrase « pas sûre à rejouer » s'affiche dans le dialogue, « Rejouer quand même » envoie un second appel portant `force: true` — et aucun autre appel ne part seul.
- [x] AC4 — Planificateur sur un jeu de 5 tâches (2 « Terminée », 1 « Échouée », 1 « En cours », 1 statut inconnu `paused`) : la première ligne est l'échouée, `paused` s'affiche brut ; « En échec (1) » ne garde qu'elle.
- [x] AC5 — Planificateur en 500 : « Lecture momentanément indisponible » et « Réessayer » ; le texte « Aucune tâche » est absent ; avec `data: []` (200) : l'état vide, et pas l'erreur.
- [x] AC6 — À 390, la pastille d'état de chaque ligne du planificateur est dans le viewport sans défilement horizontal (`getBoundingClientRect().right ≤ 390`).
- [x] AC7 — `document.title` vaut les trois titres ci-dessus.

**Fidélité** : sans objet (correctifs sans maquette propre) ; la fidélité de la page est portée par TCK-3072.

## Hors périmètre

- Tout ce qui demande TCK-3071 (verdict, « depuis », groupes, cadence, retard) : TCK-3072.
- Le récapitulatif de TCK-3070 (ce ticket confirme par `ConfirmActionDialog`).

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **État** : tuile « Tâches en échec sur 24 h », nombre à tous les niveaux, lien seulement si `usePeutAgir(geste de /system/jobs dans l'inventaire)` (`super_admin`). « Files de jobs » → « Files de tâches », « Workers » → « Traitement en arrière-plan » (noms de la maquette).
- **Tâches en échec** : compteur rendu après lecture (squelette avant, absent en erreur) ; `DataState` → `EtatDeLecture` (Réservé / gris). « Rejouer » ouvre `ConfirmActionDialog` **sans phrase** (`confirmPhrase` devient facultative : les gestes unitaires n'en ont pas, TCK-3070) ; 409 `failed_job.replay_unsafe` → phrase « pas sûre », « Rejouer quand même » → `retryFailedJob(id, { force: true })` (corps `{force:true}`, aucun corps sinon). Vocabulaire « job » → « tâche ».
- **Planificateur** : Tâche · Statut · Dernière exécution · Durée moyenne sur 7 jours (fenêtre re-mesurée : `ScheduledTaskInspector::FENETRE_MOYENNE_JOURS`) ; tri échecs d'abord ; puces « Toutes · En échec (N) » (`PuceDeFiltre`) ; `carteMobile` au téléphone ; erreur → `LectureIndisponible`, vide → « Aucune tâche planifiée n'est déclarée. » ; statuts « Échouée », « Ignorée ».
- **Pages** : serveur, `garderPageDeConsole` en première instruction (garde de recensement de TCK-3037), `generateMetadata`, `PageDeConsole` H1 « Santé » + `SousNavigation`.
- **« Aller à »** : l'inventaire n'a pas de champ de description et la palette de TCK-3036 n'en lit pas encore : les trois phrases sont posées dans `nav.superAdmin.descriptions.{health,maintenance,settings}` (clés de `cleLibelle`), **pas encore rendues** : la palette de TCK-3036 (`PaletteDeConsole.tsx`) donne la famille en sous-ligne d'une page ; la case du delta reste ouverte pour cette seule partie.
- **Preuves** : `failed-jobs.tck-3073.test.tsx` (AC2, AC3), `system-health.geste.tck-3073.test.tsx` (AC1), `ScheduledTaskTable.test.tsx` réécrit sur `doublerLApi` (AC4, AC5), `system/__tests__/titres.tck-3073.test.tsx` (AC7). Ablations rouges : `href` sans geste (AC1), compteur `?? 0` (AC2), dialogue court-circuité (AC3), tri retiré (AC4), erreur ignorée (AC5). Chrome 390 : 74 pastilles, `right` max 357, `scrollWidth` 390 (AC6) ; `document.title` relevé « Santé · … », « Planificateur · … » (AC7), viewer et support : 0 lien vers `/system/jobs`.
- **Écarts** : l'État garde son `ErrorState` (refait par TCK-3072) ; les deux tests « rejeu sans dialogue » de `FailedJobsConsole.test.tsx` sont remplacés par ceux du nouveau fichier.
- **« Aller à » (passe de fidélité 08)** : `PaletteDeConsole` rend `nav.superAdmin.descriptions.<cleLibelle>` en sous-ligne d'une page qui en a une (Santé, Maintenance, Paramètres), la famille sinon ; test `SuperAdminShell.coque.test.tsx` (« portent leur description en sous-ligne »), rouge avant le branchement.
