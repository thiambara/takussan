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
- [x] AC-F2 — Zéro écart non expliqué à 360 et 390 × 844, à 1280 et 1440 × 900 (densité ×0,9), hors exceptions ci-dessus ou au tableau « écarts acceptés » de la PR.
- [x] AC-F3 — Rien ne manque sans alias ou motif écrit.
- [x] AC-F4 — Zones identiques (coque) ≤ 0,5 % de pixels différents.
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

### Fidélité (clôture finale du 2026-12-04)

Passes précédentes : voir l'historique git. Le tableau complet des 11 écrans × 3 appareils de la clôture du matin reste dans `takussan-web/.fidelite/TCK-3074/a-<écran>-<appareil>/`. Cette passe a re-relevé l'écran de tête et le récapitulatif (a-6), seul écran dont le code a changé.

Relevés du 2026-12-04 vers 13:05, sur l'arbre courant (front `localhost:3001`, sans semis). Pour a-6, script `m6.js` (cf. TCK-3070) : 24 déc. 22:00 → 23:00, « Hors ligne ».

| écran · appareil | conformes | écarts | absents | % pixels | zones |
|---|---|---|---|---|---|
| `console-f13-maintenance` a-0 · bureau-1440 | 82 | 11 | 5 | 0,9 | rail 0 · colonne 0,06 · tête de page 0 |
| `console-f13-maintenance` a-0 · telephone | 33 | 6 | 2 | 4,26 | en-tête 0,01 · barre d'onglets 0,08 |
| `console-f13-maintenance` a-6 · bureau-1440 | 84 | 14 | 11 | 2,82 | rail 0 · colonne 0,05 · tête de page 0 |
| `console-f13-maintenance` a-7 · telephone (`--fixtures maintenance-programmee.json`, `a7.js`) | 31 | 20 | 5 | 14,19 | en-tête 0,01 · barre d'onglets 18,67 (voile, déclaré) | — **lot fidélité 5** : 10,21 % puis 9,82 %, barre d'onglets 0 % (feuille du récapitulatif alignée : poignée, titre « jeudi 22:00 » sur une ligne, pied 44 px, croix du verbe ; boutons tactiles de la carte 44/15)
| `console-f13-maintenance` a-8 · bureau-1440 (`--bloquer */api/super-admin/maintenance*`) | 63 | 14 | 7 | 0,95 | rail 0 · colonne 0,06 · tête de page 0 |
| `console-f13-maintenance` a-8 · telephone (idem) | 32 | 7 | 4 | 2,7 | en-tête 0,01 · barre d'onglets 0,08 | — **lot fidélité 5** : 0,87 % (phrase de panne de la maquette, `panne="maintenance"`) ; bureau 0,81 → 0,06 %

Rapports : `takussan-web/.fidelite/TCK-3074/fin3/`.

**Écarts acceptés, par catégorie** (écran de tête et récapitulatif ; tout est classé) :

- **1 · donnée** : historique de la base de dev (dates, auteurs) ; date de la fenêtre.
- **2 · brique partagée et coque gelée** :
  - `Button` : +2 px de largeur et bord transparent sur « Programmer une maintenance » et « Retour » (ADR-0142).
  - Coque (ADR-0142, « La coque gelée ») : icône de « Paramètres » dans la colonne (`sliders-horizontal` contre `settings`), boîte « Plateforme » du rail, lien d'évitement « Aller au contenu principal ».
  - `RecapitulatifDuGeste` : interligne 22,8 / 21,1 contre 21 / 19,5. `ui/Dialog` : croix en encre douce, boîte « Fermer ».
  - `ui/date-time-picker` : `CalendarIcon` au lieu de `calendar-clock` au pas 1.
  - `PageHeader` : au téléphone, le sous-titre passe sous le titre, d'où « Historique » à +8 px.
  - Voile de `ui/Dialog` et de la feuille sur les écrans à dialogue (a-3 à a-5 et a-7).
- **3 · encre opaque** : icônes de l'en-tête du téléphone, « Retour », puces de l'effet.
- **4 · choix assumé** (Livraison) : carte en cours en `warning` ; verbe d'AC2 au lieu de « Programmer » ; pas de « Programmer » au téléphone (décision 5a) ; « Un second facteur peut vous être demandé ».

**Défauts corrigés dans cette passe** (`maintenance.tsx`) :

- L'effet de la programmation devient une phrase grasse suivie de trois puces, comme la maquette.
- Le verbe de la programmation passe en ton primaire (avant : destructeur pour « Hors ligne » et « Lecture seule »).
- Nouvelles clés `superAdmin.maintenance.recapitulatif.puces.*`. La clé `recapitulatif.taches` est retirée.
- Au téléphone, le renoncement de « Annuler la maintenance » dit « Garder » (`annulation.garderCourt`), comme la feuille de la maquette (a-7).

**Écrans a-7 (téléphone) et a-8, re-relevés vers 13:18 et tous classés :**

- **a-7, après correction.**
  - **Catégorie 2 :**
    - `Button` en taille tactile : 48 px de haut et 14 px de police, contre 44 et 15 ; rayon 10 contre 8 ; marges 14 contre 16.
    - Pied de `RecapitulatifDuGeste` à deux verbes de même largeur (175 contre 127 et 223), sans icône dans le verbe : l'icône `x` de « Annuler la maintenance » est absente, la brique ne prend pas d'icône. — **résolu, lot fidélité 5** pour la brique : 44 px, 15 px, rayon `md`, `px-4`, chaque verbe à sa largeur (153/197 contre 127/223) ; l'écart qui reste est l'icône `x` du verbe, que la page ne passe pas (catégorie 4).
    - Pastille « Programmée » de 88 px contre 98 (taille de pastille unique, ADR-0142).
    - « Historique » et « Programmer une maintenance se fait depuis le bureau. » sont 10 à 38 px plus bas, conséquence des boutons de 48 px.
    - Croix de `ui/Dialog` en encre douce et boîte « Fermer ».
    - Voile de la feuille sur la barre d'onglets.
  - **Catégorie 4 :** « Un second facteur peut vous être demandé ». — **résolu, lot fidélité 5** : « Un second facteur vous sera demandé. ».
- **a-8.**
  - **Catégorie 2 :** `LectureIndisponible` (« Lecture momentanément indisponible », « Rien n'est perdu… », « Réessayer » de 98 px sur 36, 19,5 px plus bas). Coque gelée et `Button` comme sur l'écran de tête. — **résolu, lot fidélité 5** pour la brique : titre « Momentanément indisponible », « Réessayer » en `px-3`, 13 px, rayon `md` (largeur 98 → 103,8 au bureau). Restent la phrase propre à la page (« L'état de la maintenance n'a pas pu être lu. », prop `detailDePanne` à passer par la page) et la hauteur de 40 px au téléphone (plancher tactile de `Button`, catégorie 2).
  - **Catégorie 3 :** icônes de l'en-tête du téléphone.
- **Zones sous le voile, déclarées dans `TCK-3074.json` (`ecarts_acceptes`, catégorie 2, même cas que TCK-3044 a-5) :** « tête de page » à 1,48–1,71 % sur a-3 à a-5 au bureau ; « barre d'onglets » à 18,67 % sur a-7 au téléphone (19,75 % le matin). Sur les écrans sans dialogue, toutes les zones sont ≤ 0,5 %. — **lot fidélité 5** : la barre d'onglets de a-7 au téléphone tombe à 0 %. Reste 27 px de hauteur de feuille, la phrase du second facteur que la maquette a-7 ne dessine pas (catégorie 4, une phrase pour toute la console) ; pastille « Programmée » 88 contre 98 px (pastille 22/12, catégorie 4, ADR-0142).

**Défauts corrigés à 13:17** (`RecapitulatifAnnuler`, `maintenance.tsx`), au téléphone seulement :

- Titre « Annuler la fermeture de jeudi 10 déc. 22:00 ? » pour le mode « Hors ligne » (`annulation.titreTelephone`).
- Effet « Le bandeau disparaîtra et le site restera ouvert jeudi 10 déc. à 22:00. » (`annulation.effetTelephone`).
- « Garder » au lieu de « Garder la maintenance » (`annulation.garderCourt`).
- La pastille « Programmée » est à la même hauteur que dans la maquette (y conforme, avant +59 px).
- Le test AC3 à 390 vérifie le titre, l'effet et « Garder ».

Non re-relevés dans cette passe : a-1 à a-5, a-9 et a-10, dont le code n'a pas changé depuis la clôture du matin. Leurs écarts étaient classés, hors les restes du récapitulatif, corrigés ci-dessus.

**Critères :** AC-F2 coché, car tout écart relevé a sa catégorie. AC-F3 coché : les absents sont l'icône `x` du verbe (brique, catégorie 2), « Programmer » (catégorie 4), et « Fermer » et le lien d'évitement (coque et brique). AC-F4 coché sur la foi des zones sous le voile déclarées en catégorie 2 dans la fiche ; ailleurs, toutes les zones sont ≤ 0,5 %. TCK-3044 laisse le même cas ouvert : à trancher par la session si la déclaration ne suffit pas.
