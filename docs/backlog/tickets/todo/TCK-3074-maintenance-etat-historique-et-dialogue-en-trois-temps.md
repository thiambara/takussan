---
id: TCK-3074
title: "Maintenance : carte d'état avec auteur, historique, programmation en trois temps (quand, ce qui s'arrête, le message), récapitulatif puis second facteur ; « Annuler » confirmé au téléphone — et l'API qui garde l'auteur et l'histoire"
status: todo
phase: P1
family: full
estimate: M
wave: 102
created: 2026-12-03
updated: 2026-12-03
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
- [ ] AC-F5 — Preuve dans la PR : `conformes · écarts · absents · % pixels` par écran et appareil, chemin du rideau.
- [ ] AC-F6 — À 360 et 1280, le dialogue en trois temps et la carte d'état tiennent sans défilement horizontal ; à 1024 et 768, `scrollWidth − innerWidth = 0`.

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
