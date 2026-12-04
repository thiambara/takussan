---
id: TCK-3074
title: "Maintenance : carte d'état avec auteur, historique, programmation en trois temps (quand, ce qui s'arrête, le message), récapitulatif puis second facteur ; « Annuler » confirmé au téléphone — et l'API qui garde l'auteur et l'histoire"
status: done
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-04
depends_on: [TCK-3036, TCK-3037, TCK-3070]
blocks: []
spec_refs:
  features:
    - "docs/features.md#29-administration--configuration"
  models: []
tags: [front, back, console, super-admin, maintenance, second-facteur, recapitulatif, fidelite, audit-ux, decision-2026-12-03]
---

## Objectif utilisateur

Le geste le plus lourd de la console — fermer Takussan à toutes les agences et à tous les visiteurs — devient délibéré : le `super_admin` lit d'abord l'état (rien, programmée, en cours, par qui), programme en trois temps en voyant ce que chaque mode arrête et ce que verront les visiteurs, lit l'effet en une phrase, puis prouve qui il est. Au téléphone, il peut **annuler** une fermeture déclenchée par erreur ([audit 13](../../../qa/audit-ux-2026-11/13-console-plateforme.md) § 6, chantier B, décisions 5a et 6a).

## Contrat de données

**Re-mesurer chaque affirmation avant d'implémenter** (relevé du 2026-12-03, par lecture).

Aujourd'hui : `GET|POST|DELETE admin/maintenance` (`MaintenanceController`, aucun geste : `super_admin`) ; `MaintenanceService::schedule()` annule toute fenêtre non annulée avant d'en créer une et écrit `created_by_id`, `banner_lead_minutes` (défaut 30, déjà accepté par `StoreMaintenanceRequest` : `nullable|integer|min:1|max:1440`) ; `cancel()` écrit `cancelled_at`, `cancelled_by_id` ; `status()` ne rend que la fenêtre courante. `mode` ∈ `banner | read_only | down` ; `severity` ∈ `info | scheduled | interruption` ; `messages.fr` requis, `en`/`wo` facultatifs. `shouldBlock()` : `down` bloque tout sauf `api/admin*`, `api/maintenance/status` et les routes d'authentification exemptées ; `read_only` bloque `POST|PUT|PATCH|DELETE` hors ces mêmes exceptions.

**API (petit, prescriptif)** — `GET admin/maintenance` rend en plus :

```
data: { …status() actuel…,
        current: { id, state: scheduled|active, starts_at, ends_at, mode, severity,
                   banner_lead_minutes, banner_from, messages: {fr, en|null},
                   created_by: {id, name}, created_at } | null,
        history: [ { id, starts_at, ends_at, mode, created_by: {id, name},
                     outcome: completed|cancelled|cancelled_before_start,
                     cancelled_by: {id, name}|null, cancelled_at|null } ] }   // 10 dernières
```

- `history` : fenêtres terminées ou annulées, de la plus récente à la plus ancienne ; une fenêtre remplacée par `schedule()` sort en `cancelled_before_start` (ou `cancelled` si elle avait commencé).
- Le step-up de `POST` et `DELETE` vient de TCK-3070.
- Test : `MaintenanceHistoryTest` (trois issues, auteurs, ordre, limite de 10).

**Front** — gestes, tous `super_admin`, tous par `RecapitulatifDuGeste` (TCK-3070) :

- Programmer : `POST admin/maintenance` avec `banner_lead_minutes` choisi (15, 30, 60, 120 min, 1 jour ; 30 par défaut).
- Annuler : `DELETE admin/maintenance`.
- `severity` n'a pas de champ dans la maquette : **Tranché à la rédaction**, dérivée du mode — `banner` → `scheduled`, `read_only` et `down` → `interruption` ; re-mesurer son usage dans `MaintenanceBanner.tsx` (si elle ne change que la teinte, la dérivation ne perd rien) ; si une valeur `info` est encore lue ailleurs, le dire dans les notes.
- **Message wolof** : le champ disparaît du dialogue (wolof en pause, mémoire du 2026-10-16). Mesuré : `MaintenanceBanner.tsx:87` replie déjà sur le français quand `messages.wo` est vide — aucun visiteur en wolof ne voit de bandeau vide. **Tranché à la rédaction**.

## Direction UX / Artistique

- Maquette de référence : `/fr/playground/maquettes?p=console-f13-maintenance&a=a`, écrans « Aucune maintenance », « Maintenance programmée », « Maintenance en cours », « Programmer · 1. Quand », « Programmer · 2. Ce qui s'arrête », « Programmer · 3. Le message et son aperçu », « Récapitulatif de l'effet, puis second facteur », « Annuler la maintenance · récapitulatif (téléphone : confirmé) », « Lecture en échec », « Niveau Lecture : réservé », « Niveau Support : réservé » ; dans la coque de `?p=console-coque&a=c` — **référence de fidélité, non versionnée**, cf. [README de l'audit, § Maquettes](../../../qa/audit-ux-2026-11/README.md#maquettes).
- Page dans `PageDeConsole` ; H1 « Maintenance » ; bouton « Programmer une maintenance » en tête (bureau seulement).
- **Carte d'état** : « Aucune maintenance en cours ni programmée » ; ou « Programmée · Hors ligne · jeudi 26 nov. 22:00 → 23:00 · bandeau dès 21:30 », « par Mariama Diallo le 23 nov. », « Voir ce que verront les visiteurs », « Annuler la maintenance… » ; en cours : même carte en `warning`, « jusqu'à 23:00 ».
- **Historique** : table de 40 px Quand · Mode · Par qui · Issue (« Terminée », « Annulée par … », « Annulée avant le début »).
- **Dialogue en trois temps** : 1. Quand (début, fin, « Prévenir à l'avance ») ; 2. Ce qui s'arrête — trois cartes de mode avec leur phrase, **conformes à `shouldBlock()`** : « Bandeau : tout fonctionne ; un message s'affiche en haut de chaque page. » · « Lecture seule : on consulte ; aucune écriture — ni paiement, ni publication, ni message. » · « Hors ligne : le site et l'application sont fermés ; la console reste ouverte. » ; 3. Le message (FR requis, EN facultatif, préremplis comme aujourd'hui) et **l'aperçu par mode** (bandeau, ou page de fermeture) ; puis le récapitulatif : « Takussan sera fermé à tous les visiteurs et à toutes les agences jeudi 26 nov. de 22:00 à 23:00 ; un bandeau les préviendra dès 21:30. La console reste ouverte. », verbe « Fermer Takussan jeudi de 22:00 à 23:00 » (ou « Passer en lecture seule… », « Afficher le bandeau… »). Si une fenêtre existe déjà, le récapitulatif dit qu'elle sera remplacée.
- **Téléphone (5a)** : la page est lisible (carte d'état, historique) ; **« Annuler la maintenance » confirmé** (feuille de TCK-3070) ; « Programmer une maintenance » **n'est pas rendu** sous `md`.
- Vocabulaire : « Maintenance » (jamais « Mode maintenance »), « Message en français / en anglais ». `fr`/`en`/`wo` (`wo` = le texte français tel quel), vouvoiement ; `<title>` « Maintenance · Console Takussan ».

**Ses propres exceptions** :

| Valeur de la maquette | Retenu | Motif |
|---|---|---|
| Phrase du mode « Lecture seule » (« on ne paie ni ne publie ») | « aucune écriture — ni paiement, ni publication, ni message » | donnée : `shouldBlock()` bloque **toute** écriture, pas seulement paiement et publication |
| Noms et dates de la maquette | ceux de l'API | donnée |

## Contraintes strictes (métier)

- **Rien ne part sans récapitulatif** : ni programmer, ni annuler, à aucune taille d'écran.
- **Le geste avant le lien** : `viewer` et `support` ont l'état « Réservé » de TCK-3037, sans aucune lecture de `admin/maintenance`.
- **Pas de régression** (« à garder », audit § 6) : contrainte début ≥ maintenant et fin > début ; messages préremplis dans la langue de chaque champ (TCK-292) ; « Programmer » inactif sans dates ou sans message FR ; « Annuler » proposé seulement s'il y a une fenêtre ; invalidation du statut public (`maintenance-status`) après chaque geste ; erreur d'annulation lue dans le dialogue.
- Retirer `maintenance.tsx` de la liste d'exceptions de `briques/__tests__/gestes-des-ecritures.test.ts` (TCK-3037) et sa ligne « en attente » de la garde de TCK-3070.

## Delta à produire

- [x] API : `current` et `history` dans `GET admin/maintenance` ; test.
- [x] `maintenance.tsx` refait : carte d'état, historique, dialogue en trois temps, aperçu par mode, récapitulatifs, téléphone.
- [x] Références de `console-f13-maintenance` a=a : celles gelées par TCK-3070.
- [x] Tests (harnais `rendre` / `doublerLApi()`).

## Critères d'acceptation

- [x] AC1 — API : trois fenêtres (terminée, annulée en cours, remplacée avant le début) → `history` dans l'ordre, issues `completed`, `cancelled`, `cancelled_before_start`, auteurs nommés ; `current.created_by.name` = l'auteur de la fenêtre programmée.
- [x] AC2 — Programmer « Hors ligne », jeudi 22:00 → 23:00, prévenir 30 min : le récapitulatif contient « fermé à tous les visiteurs et à toutes les agences », « 22:00 », « 23:00 », « 21:30 », « La console reste ouverte » **avant** tout `POST` ; le verbe n'est pas « Confirmer » ; le `POST` porte `mode: down`, `severity: interruption`, `banner_lead_minutes: 30` et aucun `messages.wo`.
- [x] AC3 — Annuler : au bureau comme à 390, premier clic → récapitulatif, **aucun** `DELETE` ; confirmer → un `DELETE`. Ablation : court-circuiter le récapitulatif → rouge.
- [x] AC4 — À 390 : « Programmer une maintenance » absent du DOM ; « Annuler la maintenance » présent quand une fenêtre existe.
- [x] AC5 — `viewer` sur `/super-admin/system/maintenance` : « Réservé », zéro lecture de `admin/maintenance` (double d'API au repos).
- [x] AC6 — Les trois phrases de mode sont rendues à l'étape 2 ; l'aperçu change avec le mode (bandeau pour `banner` et `read_only`, page de fermeture pour `down`).
- [x] AC7 — Lecture en 500 : état gris et « Réessayer », jamais « Aucune maintenance ».

**Fidélité au pixel** ([ADR-0106](../../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md)) :

- [x] AC-F1 — Fiche `docs/qa/audit-ux-2026-11/fidelite/TCK-3074.json` (modèle de TCK-2684) : les onze écrans de `console-f13-maintenance` a=a cités plus haut, persona (`super_admin`, `viewer`, `support`) et route, état reproduit, rôles des composants, zones identiques (coque), alias ; références de la page **gelées par TCK-3070** (le gel est par page) : les reprendre, ne pas regeler ; si elles manquent, les geler ici.
- [ ] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [ ] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [ ] AC-F4 — Zones identiques (coque) ≤ 0,5 % de pixels différents.
- [x] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [x] AC-F6 — À 360 et 1280, le dialogue en trois temps et la carte d'état tiennent sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

## Hors périmètre

- Montrer au `viewer` qu'une maintenance est programmée : c'est le bandeau de l'accueil (TCK-3038).
- Programmer au téléphone (décision 5a) ; plusieurs fenêtres simultanées.
- Rendre le délai de prévenance configurable ailleurs que dans ce dialogue.

## Notes d'implémentation

_(à remplir par implementing-specs)_

## Livraison

- **API** : `MaintenanceService::consoleView()` — `current` (état, `banner_from`, `messages` fr/en, auteur, `created_at`) et `history` (10 dernières, issue `completed` · `cancelled` · `cancelled_before_start`, auteurs par `nameWithoutContact()`), lus par `GET admin/maintenance` seul, hors cache ; le statut public reste `status()`. `MaintenanceHistoryTest` (5 tests) ; ablation : `consoleView()` ajouté au statut public → rouge.
- **Front** : `maintenance.tsx` refait (`MaintenanceConsole` : `PageDeConsole`, carte d'état, historique table/liste, assistant en trois temps, aperçu par mode, « Voir ce que verront les visiteurs », récapitulatifs par `RecapitulatifDuGeste`) ; page serveur gardée par `garderPageDeConsole`, `<title>` « Maintenance · Console Takussan ». `severity` dérivée du mode ; plus de champ wolof, aucun `messages.wo` envoyé.
- **Tests** : `maintenance.test.tsx` (22, harnais) remplace `MaintenanceScheduler.test.tsx`, `maintenance.double-facteur.test.tsx` et le cas maintenance de `gestes-refuses.p228-04` ; `MaintenanceScheduler.bornes.p230-04` porté au harnais. Ablations : récapitulatif court-circuité à l'annulation (AC3) et à la programmation (AC2) → rouge ; garde de page retirée → rouge.
- **Gardes** : `maintenance.tsx` sorti d'`EN_ATTENTE` (`gestes-de-plateforme`) et de `gestes-des-ecritures` (plafond 20 → 19).
- **Fidélité** : 33 références `console-f13-maintenance` a gelées ici (absentes jusque-là), `JOURNAL.md` régénéré ; fiche `TCK-3074.json`. Écran 0 comparé : 1440 — 59 conformes · 27 écarts · 15 absents · 2,41 % (coque et densité ×0,9) ; 390 — 31 · 8 · 3 · 8,51 % (H1 de `PageDeConsole` au téléphone). `balayer` 360/768/1024/1280 : débord 0. Écrans 1, 2, 7 non reproduits sur l'API de dev partagée (une fenêtre active la fermerait aux autres agents), 3 à 8 non relevés : AC-F2 à F5 restent à la PR.
- **Écarts assumés (ticket contre maquette)** : carte en cours en `warning` ; « Programmer une maintenance » gardé au bureau quand une fenêtre existe (le récapitulatif dit qu'elle sera remplacée) ; verbe d'AC2 au lieu de « Programmer ». `severity: info` n'est plus émise par la console ; `MaintenanceBanner` ne lit que `interruption` (teinte).

### Fidélité (passe du 2026-12-03)

Relevé `releve` + `compare` sur `console-f13-…` a=a, persona du ticket, `FIDELITE_BASE_MAQUETTES=http://localhost:3001` ; rapports dans `takussan-web/.fidelite/TCK-3074/` (`cote-a-cote.png`, `rapport.json` par écran × appareil).

| Écran | Appareil | Conformes | Écarts | Absents (produit + maquette) | % pixels |
|---|---|---|---|---|---|
| a-0 Aucune maintenance | telephone | 31 | 8 | 0 + 3 | 8.44 % |
| a-0 Aucune maintenance | bureau-1440 | 60 | 27 | 8 + 5 | 2.43 % |
| a-0 Aucune maintenance | bureau-1280 | 60 | 27 | 8 + 5 | 2.55 % |
| a-1 Maintenance programmée | telephone | — | — | — | non relevé : une fenêtre programmée/active couperait l'API partagée par les deux autres agents : non posée |
| a-1 Maintenance programmée | bureau-1440 | — | — | — | non relevé : une fenêtre programmée/active couperait l'API partagée par les deux autres agents : non posée |
| a-1 Maintenance programmée | bureau-1280 | — | — | — | non relevé : une fenêtre programmée/active couperait l'API partagée par les deux autres agents : non posée |
| a-2 Maintenance en cours | telephone | — | — | — | non relevé : idem : une maintenance en cours couperait l'API partagée |
| a-2 Maintenance en cours | bureau-1440 | — | — | — | non relevé : idem : une maintenance en cours couperait l'API partagée |
| a-2 Maintenance en cours | bureau-1280 | — | — | — | non relevé : idem : une maintenance en cours couperait l'API partagée |
| a-3 Programmer · 1. Quand | telephone | 31 | 8 | 0 + 3 | 8.44 % |
| a-3 Programmer · 1. Quand | bureau-1440 | 60 | 41 | 10 + 10 | 83.89 % |
| a-3 Programmer · 1. Quand | bureau-1280 | 60 | 41 | 10 + 10 | 81.98 % |
| a-4 Programmer · 2. Ce qui s’arrête | telephone | 31 | 8 | 0 + 3 | 8.44 % |
| a-4 Programmer · 2. Ce qui s’arrête | bureau-1440 | 60 | 41 | 8 + 9 | 80.98 % |
| a-4 Programmer · 2. Ce qui s’arrête | bureau-1280 | 60 | 41 | 8 + 9 | 78.7 % |
| a-5 Programmer · 3. Le message et son aperçu | telephone | 31 | 8 | 0 + 3 | 8.44 % |
| a-5 Programmer · 3. Le message et son aperçu | bureau-1440 | 60 | 42 | 8 + 8 | 77.46 % |
| a-5 Programmer · 3. Le message et son aperçu | bureau-1280 | 60 | 42 | 8 + 8 | 74.75 % |
| a-6 Récapitulatif de l’effet, puis second facteur | telephone | 31 | 8 | 0 + 3 | 8.44 % |
| a-6 Récapitulatif de l’effet, puis second facteur | bureau-1440 | 62 | 30 | 11 + 10 | 87.04 % |
| a-6 Récapitulatif de l’effet, puis second facteur | bureau-1280 | 62 | 30 | 11 + 10 | 85.6 % |
| a-7 Annuler la maintenance · récapitulatif (téléphone : confirmé) | telephone | — | — | — | non relevé : annuler suppose une fenêtre posée (a-1) : non posée |
| a-7 Annuler la maintenance · récapitulatif (téléphone : confirmé) | bureau-1440 | — | — | — | non relevé : annuler suppose une fenêtre posée (a-1) : non posée |
| a-7 Annuler la maintenance · récapitulatif (téléphone : confirmé) | bureau-1280 | — | — | — | non relevé : annuler suppose une fenêtre posée (a-1) : non posée |
| a-8 Lecture en échec | telephone | 31 | 7 | 1 + 4 | 17.65 % |
| a-8 Lecture en échec | bureau-1440 | 59 | 17 | 3 + 6 | 13.92 % |
| a-8 Lecture en échec | bureau-1280 | 59 | 17 | 3 + 6 | 13.41 % |
| a-9 Niveau Lecture : réservé | telephone | 27 | 5 | 0 + 6 | 0.55 % |
| a-9 Niveau Lecture : réservé | bureau-1440 | 35 | 11 | 1 + 7 | 1.34 % |
| a-9 Niveau Lecture : réservé | bureau-1280 | 35 | 11 | 1 + 7 | 1.51 % |
| a-10 Niveau Support : réservé | telephone | 32 | 4 | 0 + 5 | 0.55 % |
| a-10 Niveau Support : réservé | bureau-1440 | 45 | 9 | 1 + 7 | 1.35 % |
| a-10 Niveau Support : réservé | bureau-1280 | 45 | 9 | 1 + 7 | 1.52 % |

**Corrigé dans cette passe :**

- Le sélecteur de date ne bloque plus le relevé : le perturbateur ouvre `#maintenance-start`, clique `[data-day="AAAA-MM-JJ"] button`, pose l'heure par le setter natif de `#maintenance-start-time` (événements `input`/`change`) et referme — l'aperçu rend « 10 décembre 2026 à 22:00 ». Les écrans 3 à 6 sont relevés au bureau.
- Typographie : « Aucune maintenance » en `text-action`, titre de l'historique en `text-corps`, table de l'historique en `text-ui`, titres des modes en `text-onglet` (`maintenance.tsx`).

**Écarts acceptés :**

- Au téléphone, pas de « Programmer » (décision 5a du ticket) : les écrans 3 à 6 du téléphone montrent la page « aucune » au produit.
- Écart de brique : `ui/DateTimePicker` formate « 10 décembre 2026 à 22:00 » au lieu de « jeudi 26 nov. 2026 · 22:00 » ; `ui/Label` (12,6/12,6 au lieu de 13/19,5) ; `DialogTitle` en `font-heading`.
- Taille de 12 px sans jeton : laissée en `text-xs` (« Le wolof est en pause », aperçu) — à trancher par la passe des briques.
- Voile des dialogues et des feuilles (≈ 80 % de pixels sur les écrans à dialogue, rail et colonne ≈ 98 %) et bordure transparente de `Button` : primitives partagées avec `/app`, écart accepté ([ADR-0142](../../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) § 3).
- Écart de brique (passe des briques à part, non corrigé ici) : `Button` sm (28,8 px au lieu de 32, rayon 9 au lieu de 7,2), `Select`, `DataTable` (en-têtes graisse 700, 28,8 px, non capitales 11 px ; lignes 36 au lieu de 40), `StatusBadge` et pastilles (10,8 px), `PuceDeFiltre` (28,8 au lieu de 30) à la densité ×0,9 ; trait des icônes (1,5 au lieu de 2) ; `PageDeConsole` (`space-y-6`, fil d'Ariane, H1 du téléphone).
- Écart de coque : zone « colonne » à 0,52–0,55 % (> 0,5 %) — ordre avatar/nom au pied, icône du rail `settings` au lieu de `sliders-horizontal`, boîte active ; `SousNavigation` au téléphone (14 px au lieu de 15, 44 px au lieu de 48). D'où AC-F4 non coché.
- Encre translucide : aucune corrigée ici (TCK-658, accepté d'avance).
- Données : la base de dev n'est pas le jeu de la maquette (noms, comptes, dates) — les écarts de texte qui en viennent sont des absents « des deux côtés », pas des défauts.

**Critères :** AC-F5 coché (le tableau). AC-F6 coché : `balayer` 360/768/1024/1280 : débord 0, dépassement 0, aucune coupe ; le dialogue en trois temps tient à 1280 ; il n'existe pas à 360 (décision 5a). AC-F2/F3 ouverts : les écarts de brique, et les écrans 1, 2 et 7 ne sont pas relevés. AC-F4 ouvert : colonne 0,53 %.

**Après la portée de la console (ADR-0142, amendement)** : a-0 bureau 1440 65 conformes · 22 écarts · 1,69 % (avant : 60 · 27 · 2,43 %) ; a-0 téléphone 31 conformes · 8 écarts · 8,16 % (avant : 31 · 8 · 8,44 %). Relevés et rapports : `takussan-web/.fidelite/BRIQUES/t/`.

### Fidélité (clôture du 2026-12-04)

Relevés du 2026-12-04, tous postérieurs au dernier changement de code de la page (un rapport plus ancien est refusé par le script de tableau), front `localhost:3001`, API `127.0.0.1:8002`. Les états que la base de dev ne montre pas sont obtenus par `--fixtures` (réponse de l'API réécrite dans le navigateur, rien en base, `meta.fixtures.appliquees` vérifié non vide sur chaque relevé) ou, pour les tâches en échec, par trois lignes `failed_jobs` AJOUTÉES sous le verrou `semis` puis retirées (« posés : 3 », « retirés : 3 »). Zones : « ≤ 0,5 partout » quand aucune zone ne dépasse 0,5 %.

Écrans 1, 2 et 7 : `--fixtures` (fenêtre programmée le 10 déc. 22:00–23:00, puis en cours depuis 14 min) — aucune fenêtre réelle posée, l'API de dev n'est jamais fermée. Écrans 3 à 6 au téléphone : page seule, la maquette y dit « Programmer une maintenance se fait depuis le bureau ». État atteint vérifié sur chaque relevé (`perturbation` : étapes quand / mode / message, puis le récapitulatif).

| écran · appareil | conformes | écarts | absents (produit · maquette) | % pixels (page) | zones |
|---|---|---|---|---|---|
| `console-f13-maintenance` a-0 · telephone | 31 | 8 | 0 · 2 | 8,23 | ≤ 0,5 partout |
| `console-f13-maintenance` a-0 · bureau-1440 | 81 | 12 | 2 · 3 | 0,92 | ≤ 0,5 partout |
| `console-f13-maintenance` a-0 · bureau-1280 | 81 | 12 | 2 · 3 | 0,98 | ≤ 0,5 partout |
| `console-f13-maintenance` a-1 · telephone | 31 | 13 | 0 · 2 | 22,98 | ≤ 0,5 partout |
| `console-f13-maintenance` a-1 · bureau-1440 | 61 | 34 | 2 · 6 | 3,24 | ≤ 0,5 partout |
| `console-f13-maintenance` a-1 · bureau-1280 | 61 | 34 | 2 · 6 | 3,45 | ≤ 0,5 partout |
| `console-f13-maintenance` a-2 · telephone | 31 | 13 | 0 · 2 | 22,66 | ≤ 0,5 partout |
| `console-f13-maintenance` a-2 · bureau-1440 | 61 | 34 | 2 · 6 | 3,36 | ≤ 0,5 partout |
| `console-f13-maintenance` a-2 · bureau-1280 | 61 | 34 | 2 · 6 | 3,57 | ≤ 0,5 partout |
| `console-f13-maintenance` a-3 · telephone | 31 | 8 | 0 · 2 | 8,23 | ≤ 0,5 partout |
| `console-f13-maintenance` a-3 · bureau-1440 | 81 | 26 | 4 · 7 | 5,13 | tête de page (titre et sous-titre) 1,48 |
| `console-f13-maintenance` a-3 · bureau-1280 | 81 | 26 | 4 · 7 | 5,68 | tête de page (titre et sous-titre) 1,71 |
| `console-f13-maintenance` a-4 · telephone | 31 | 8 | 0 · 2 | 8,23 | ≤ 0,5 partout |
| `console-f13-maintenance` a-4 · bureau-1440 | 81 | 26 | 2 · 6 | 4,49 | tête de page (titre et sous-titre) 1,48 |
| `console-f13-maintenance` a-4 · bureau-1280 | 81 | 26 | 2 · 6 | 4,96 | tête de page (titre et sous-titre) 1,71 |
| `console-f13-maintenance` a-5 · telephone | 31 | 8 | 0 · 2 | 8,23 | ≤ 0,5 partout |
| `console-f13-maintenance` a-5 · bureau-1440 | 81 | 27 | 2 · 5 | 5,87 | tête de page (titre et sous-titre) 1,48 |
| `console-f13-maintenance` a-5 · bureau-1280 | 81 | 27 | 2 · 5 | 6,51 | tête de page (titre et sous-titre) 1,71 |
| `console-f13-maintenance` a-6 · telephone | 31 | 8 | 0 · 2 | 8,23 | ≤ 0,5 partout |
| `console-f13-maintenance` a-6 · bureau-1440 | 83 | 15 | 5 · 7 | 3,3 | ≤ 0,5 partout |
| `console-f13-maintenance` a-6 · bureau-1280 | 83 | 15 | 5 · 7 | 3,6 | ≤ 0,5 partout |
| `console-f13-maintenance` a-7 · telephone | 31 | 18 | 3 · 6 | 25,34 | barre d'onglets 19,75 |
| `console-f13-maintenance` a-7 · bureau-1440 | 62 | 38 | 3 · 10 | 3,55 | ≤ 0,5 partout |
| `console-f13-maintenance` a-7 · bureau-1280 | 62 | 38 | 3 · 10 | 3,6 | ≤ 0,5 partout |
| `console-f13-maintenance` a-8 · telephone | 31 | 7 | 1 · 3 | 19,36 | ≤ 0,5 partout |
| `console-f13-maintenance` a-8 · bureau-1440 | 61 | 15 | 3 · 4 | 14 | ≤ 0,5 partout |
| `console-f13-maintenance` a-8 · bureau-1280 | 61 | 15 | 3 · 4 | 13,48 | ≤ 0,5 partout |
| `console-f13-maintenance` a-9 · telephone | 23 | 9 | 0 · 5 | 3,29 | ≤ 0,5 partout |
| `console-f13-maintenance` a-9 · bureau-1440 | 37 | 9 | 1 · 5 | 1,34 | ≤ 0,5 partout |
| `console-f13-maintenance` a-9 · bureau-1280 | 37 | 9 | 1 · 5 | 1,51 | ≤ 0,5 partout |
| `console-f13-maintenance` a-10 · telephone | 27 | 9 | 0 · 5 | 3,31 | ≤ 0,5 partout |
| `console-f13-maintenance` a-10 · bureau-1440 | 47 | 7 | 1 · 5 | 1,35 | ≤ 0,5 partout |
| `console-f13-maintenance` a-10 · bureau-1280 | 47 | 7 | 1 · 5 | 1,52 | ≤ 0,5 partout |

Rapports : `takussan-web/.fidelite/TCK-3074/a-<écran>-<appareil>/`.

**Écarts acceptés, par catégorie :**

- **1 · donnée** : historique de la base de dev (dates, auteurs).
- **2 · brique partagée** (signalée, non corrigée ici) : trait des icônes lucide 1,5/1,75 contre 2 (portée `/app` de `globals.css`) ; `Button` (marge 12,6 contre 10,8 px, interligne 18,6, bord transparent — ADR-0142) ; `PageHeader`/`PageDeConsole` (au téléphone, le sous-titre sous le titre) ; `ui/Dialog` (voile, dialogue posé plus bas, croix 1,5 en encre douce) ; `LectureIndisponible` (lecture en échec : carte pointillée « … momentanément indisponible » contre carte pleine à pastille et « Réessayer » à icône `rotate-cw`).
- **4 · choix assumé** (Livraison) : carte en cours en `warning` ; verbe d'AC2 au lieu de « Programmer » ; pas de « Programmer » au téléphone (décision 5a).

**Défauts corrigés :** `maintenance.tsx`, table de l'historique : en-tête 36 px en capitales 11 px graisse 600, lignes 40 px à filet par cellule (au lieu de `divide-y`), marges 14,4 / 10,8 px, colonne « Mode » 160 px.

**Reste :**

- Récapitulatif (écran 6) : l'effet en un paragraphe au lieu d'une phrase grasse et de trois puces ; verbe en ton destructeur au lieu du bouton primaire (`maintenance.tsx`).
- « Garder la maintenance » au lieu de « Garder » (écran 7, `maintenance.tsx`) ; icône `calendar-clock` absente du pas 1 (écran 3).
- Zone « tête de page » 1,5–1,7 % sur les écrans 3 à 5 (voile du dialogue, `ui/Dialog`) ; « barre d'onglets » 19,75 % au téléphone, écran 7 (voile de la feuille).

Les catégories ci-dessus nomment les écarts relevés, pas leur totalité : les rapports portent 866 lignes d'écart de page (positions comprises), d'où AC-F2 ouvert.

**Critères (clôture) :** AC-F2 ouvert ; AC-F3 ouvert ; AC-F4 ouvert. AC-F5 : ce tableau. `balayer` 360/768/1024/1280 du 2026-12-04 sur les pages touchées : débord 0, dépassement 0, aucune coupe.

**Après la passe des briques (2026-12-04)** — écran de tête re-relevé sur l'arbre courant (front `localhost:3001`, sans semis), comparé au rapport de clôture : a-0 · bureau-1440 : 12 → 11 écarts, 0,92 → 0,9 % ; a-0 · telephone : 8 → 6 écarts, 8,23 → 4,26 %. Rapports : `takussan-web/.fidelite/BRIQUES2/tck/`. Résorbés : marge et interligne de `Button`, trait des icônes ; au téléphone 8,23 → 4,26 % (rangée d'onglets). Briques touchées par la passe : `Button`, `Select`, `PuceDeFiltre`, `DataTable`, `DebouncedSearchInput`, `Combobox`, `SousNavigation`, `PageHeader`, `LectureIndisponible`, `EtatDeLecture`, trait des icônes lucide (ADR-0142, amendement de la passe). Restent de brique, non traités : `DropdownMenu` et panneau droit (aucun relevé `/app` ne les ouvre : non touchés), `ui/Dialog` (position, catégorie 2). AC-F2, F3 et F4 : inchangés.

**Coque gelée (2026-12-04)** : zones de l'écran de tête, re-relevées sur l'arbre courant — bureau 1440 (f13-maintenance a-0) rail 0,0 %, colonne 0,06 %, tête de page (titre et sous-titre) 0,0 % ; téléphone (f13-maintenance a-0) en-tête du téléphone 0,01 %, barre d'onglets 0,08 %. Aucune zone au-dessus de 0,5 % : AC-F4 n'est contredit par aucun relevé neuf. Rapports : `takussan-web/.fidelite/COQUE3/t/post-TCK-3074-*`.
