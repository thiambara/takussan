# Famille 13 — Console `/super-admin` : Plateforme (santé, maintenance, paramètres, IA, journal d'audit) et Vitesse du site

> Audit du 2026-12-03 sur `docs/audit-console-super-admin` (41b94c45b, puis 1415bbe97 : seul un fichier
> d'audit a changé entre les deux). Méthode, sévérités et limites : [README](README.md). Forme et cadre :
> [famille 08](08-console-coque-et-accueil.md), dont la section « Retenu par le porteur (2026-12-03) »
> s'applique ici sans être rouverte : **coque c** (Lin, rail de six familles + colonne de la famille
> active, niveau affiché, « Aller à », densité ×0,9, lignes de table de 40 px), décisions 1a à 12a,
> **bureau d'abord**. Décision d'architecture : [ADR-0142](../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) ;
> brique des onglets : [TCK-3037](../../backlog/tickets/todo/TCK-3037-briques-de-la-console.md) (`SousNavigation`).
> Bureau 1440 × 900, téléphone 390 × 844 tactile, Chrome jetable connecté par l'écran de connexion réel
> (e-mail, mot de passe, TOTP), `next dev`, front `localhost:3001`.
> Opérateurs : `super@takussan.sn` (`super_admin`), `viewer@audit.takussan.sn` (`viewer`),
> `support@audit.takussan.sn` (`support`).
> Captures : `scratchpad/audit-console/captures/f13/` (non versionnées).

**Périmètre.** Onze pages : `system` (l'index), `system/health`, `system/jobs`, `system/scheduler`,
`system/maintenance`, `settings`, `feature-flags`, `integrations`, `ai`, `audit`, et **`web-vitals`**
(« Vitesse du site », TCK-3025), apparue après l'inventaire de la famille 08. Le cadre retenu (décision 7a
de la famille 08, ADR-0142 § 4) fixe la structure : **Santé à trois onglets** (État · Tâches en échec ·
Planificateur), `/system` qui y redirige, **Maintenance** à part, **Paramètres à trois onglets**
(Plateforme · Fonctions activables · Intégrations), IA et Journal d'audit en entrées propres. Les
approches ci-dessous varient **le contenu** de ces onglets, jamais leur liste.

**Qui vient ici, et pour quoi.** Les gestes de la famille (`PlatformAbility::forLevel()`,
`routes/api/admin.php:187-208`, `:254-279`, `:293-301`) :

| Page | Route d'API | Geste | `viewer` | `support` | `super_admin` |
|---|---|---|---|---|---|
| Santé › État | `GET admin/health` | `platform.health.view` | oui | oui | oui |
| Santé › Planificateur | `GET admin/scheduler` | `platform.health.view` | oui | oui | oui |
| Santé › Tâches en échec | `admin/jobs/failed*` | aucun (super seul) | — | — | oui |
| Maintenance | `admin/maintenance` | aucun | — | — | oui |
| Paramètres (3 onglets) | `admin/settings`, `feature-flags`, `integrations` | aucun (`platform.settings.manage` existe, la colonne le lit) | — | — | oui |
| IA | `admin/ai/*` | `platform.ai.view` / `.manage` | — | — | oui |
| Journal d'audit | `admin/audit*` | aucun | — | — | oui |
| Vitesse du site | `GET admin/web-vitals` | `platform.reports.view` | oui | oui | oui |

- **`super_admin`** (le porteur, un associé). Il vient **quand quelque chose ne va pas** : une alerte
  tombe (« santé dégradée », « file à l'arrêt », « rafale d'échecs de tâches »), une agence appelle
  parce qu'un paiement ne passe pas, un e-mail n'arrive pas. Il lit la santé, retrouve la tâche en
  échec, la rejoue ; il programme une maintenance avant un déploiement ; il règle rarement un paramètre,
  un drapeau, une intégration de paiement d'agence, un modèle d'IA ; il ouvre le journal d'audit pour
  savoir **qui a fait quoi** (« qui a suspendu cette agence ? »). Une partie de ces moments arrive **au
  téléphone**, le soir : c'est pourquoi la santé est un geste urgent (décision 2 du porteur).
- **`viewer`** (associé, investisseur). Il passe voir **si la plateforme tient** : Santé (État,
  Planificateur) et Vitesse du site. Rien d'autre ici ne lui est ouvert.
- **`support`**. Même ouverture que le `viewer` dans cette famille. Il lit la santé quand une personne
  se plaint (« je ne reçois pas le SMS ») pour savoir si c'est elle ou la plateforme.

**La mesure de succès de la famille** : en **une lecture**, au bureau comme au téléphone, l'opérateur
sait (1) si la plateforme va bien et, sinon, **quel service, depuis quand, et quoi faire** ; (2) quelle
tâche a échoué, **laquelle en mots** et s'il peut la rejouer sans risque ; (3) ce qu'un réglage, un
drapeau ou une intégration va changer **et pour qui**, avant de l'enregistrer ; (4) qui a fait quoi, en
phrases. Aucun geste qui touche toute la plateforme (maintenance, drapeau, réglage, coupure d'un usage
d'IA) ne part sans récapitulatif ; aucun niveau ne voit un lien vers un refus ni un « 0 » qui cache une
lecture refusée.

**Limites de l'environnement relevées**

- **Machine chargée** (`load average` de 12 à 36 sur 8 cœurs). Aucune lenteur n'est comptée.
- **Travail en cours dans l'arbre partagé.** Pendant l'audit, TCK-3035 (inventaire de la console) était
  en cours d'écriture dans le même arbre : `system/page.tsx`, `SuperAdminSidebar.tsx` et les trois
  dictionnaires étaient modifiés (non commités). Conséquences : (a) l'**index `/system`** a été capturé
  **avant** sa transformation en redirection (super, viewer, 01:38-01:40) ; une capture postérieure
  (`system-viewer-tel.png`) montre déjà la redirection vers la santé ; (b) une série de captures a rendu
  **500** (`MISSING_MESSAGE: nav.superAdmin.groups`) le temps d'une édition des dictionnaires
  (`settings-super-bureau-bas2.png`, `f13-support-500.log`). Ces 500 **ne sont pas des constats**. Les
  constats citent l'arbre commité (41b94c45b).
- **`support`** : capturé après le retour de l'arbre (lot `f13-support.log`) ; son ouverture dans la
  famille est celle du `viewer` (`forLevel()`), et ses écrans le confirment.
- **Aucune tâche en échec en base** (`failed_jobs` : 0) : la liste et le **dialogue de détail** sont
  décrits **à la lecture du code** (`failed-jobs.tsx`). Aucune tâche n'a été provoquée en échec pour en
  produire : un échec réel déclenche des alertes.
- **Aucune fenêtre de maintenance** : l'état « programmée » et « active » est décrit au code
  (`maintenance.tsx:77-101`). Rien n'a été programmé (une fenêtre affiche un bandeau à tous les
  visiteurs).
- **Lecture seule stricte** : aucun bouton qui écrit n'a été pressé — « Couper », « Retirer »,
  « Réinitialiser », « Tester la connexion » (IA), « Rejouer », « Tester » (drapeau, intégration),
  « Annuler la fenêtre », « Enregistrer ». Les dialogues « Configurer » (drapeau) et « Éditer »
  (intégration) ont été ouverts puis abandonnés. Plusieurs de ces boutons **écrivent au clic, sans
  dialogue** : le constat se fonde sur le code.
- **Données de démo** (signalées une fois, jamais comptées) : 8 intégrations de paiement d'agence en
  `sandbox` jamais testées (« État inconnu ») ; journal d'audit daté jusqu'en janvier 2027 ; une
  poignée de mesures de vitesse seulement (1 à 8 par case) ; e-mail « dégradé » parce que le pilote
  local n'envoie rien (attendu en développement, mais c'est bien ce que la page affiche).
- **Outils de `next dev`** (le rond « N ») et bouton flottant « Messagerie » (décision 10a, déjà
  retenue) : non comptés.

## Pages

1. [L'index `/super-admin/system`](#1-lindex--super-adminsystem)
2. [Santé › État : `/system/health`](#2-santé--état--systemhealth)
3. [Santé › Tâches en échec : `/system/jobs`](#3-santé--tâches-en-échec--systemjobs)
4. [Santé › Planificateur : `/system/scheduler`](#4-santé--planificateur--systemscheduler)
5. [Santé, la page à trois onglets : bureau et téléphone](#5-santé-la-page-à-trois-onglets--bureau-et-téléphone)
6. [Maintenance : `/system/maintenance`](#6-maintenance--systemmaintenance)
7. [Paramètres › Plateforme : `/settings`](#7-paramètres--plateforme--settings)
8. [Paramètres › Fonctions activables : `/feature-flags`](#8-paramètres--fonctions-activables--feature-flags)
9. [Paramètres › Intégrations : `/integrations`](#9-paramètres--intégrations--integrations)
10. [Intelligence artificielle : `/ai`](#10-intelligence-artificielle--ai)
11. [Journal d'audit : `/audit`](#11-journal-daudit--audit)
12. [Vitesse du site : `/web-vitals`, et où elle doit vivre](#12-vitesse-du-site--web-vitals-et-où-elle-doit-vivre)

Puis : [Navigation de la famille](#navigation-de-la-famille--bureau-et-téléphone),
[Transversal](#transversal), [Synthèse](#synthèse),
[Décisions qui reviennent au porteur](#décisions-qui-reviennent-au-porteur).

---

## 1. L'index — `/super-admin/system`

Code : `app/(super-admin)/super-admin/system/page.tsx` (99 lignes, TCK-360, TCK-365) ; entrée de colonne
« Système », geste `platform.health.view` (`SuperAdminSidebar.tsx:190-203`).

**Rôle business.** Aucun en propre : c'est un sommaire, parent d'un groupe de la colonne. ADR-0142 § 4
le remplace par une redirection vers Santé (TCK-3035, en cours d'écriture pendant l'audit).

**Fonctions existantes : à garder** (pour qu'aucune porte ne se perde à la redirection)

- `<title>` « Système — Console Takussan », H1 « Système », sous-titre « Les trois écrans techniques
  de la plateforme, et les paramètres globaux. »
- Cinq cartes-liens : Healthcheck (« État des dépendances — base, cache, stockage, mail, SMS — et jobs
  échoués. »), Jobs échoués, Mode maintenance (« Fermer la plateforme aux utilisateurs… »), Scheduler,
  Ouvrir les paramètres (« Devises, formats, frais et limites techniques… »). Grille de 2 colonnes dès
  `sm` (`system-super-bureau.png`).
- La **phrase de chaque carte** est la seule description de ces pages dans la console : elle doit
  survivre comme sous-titre des onglets ou description dans « Aller à ».

**Ce que voit chaque niveau** : `super_admin`, les cinq cartes, toutes ouvertes. `viewer` et `support`,
**les mêmes cinq cartes**, dont trois mènent à un refus (Jobs échoués, Mode maintenance, Paramètres)
(`system-viewer-bureau.png`).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `viewer`, `support` | **Trois cartes sur cinq mènent à une page fermée.** La page ne lit aucun geste (`system/page.tsx:37-68`) : le `viewer` clique « Jobs échoués », « Mode maintenance » ou « Ouvrir les paramètres » et arrive sur une erreur (§ 3, § 6, § 7). C'est la règle « le geste avant le lien » (ADR-0142 § 2) prise en défaut sur la page d'entrée de la famille. |
| P3 | page | Le sous-titre annonce « trois écrans » pour cinq cartes ; « Healthcheck » et « Scheduler » ici, « Santé » et « Planificateur » dans la colonne : deux noms pour la même page. |

**Proposition** : la redirection d'ADR-0142 (`/system` → `/system/health`, requête conservée). Les
phrases des cartes deviennent les descriptions des onglets dans « Aller à ». Pas de maquette.

---

## 2. Santé › État — `/system/health`

Code : `system/health/page.tsx` (19 lignes, client), `components/admin/super/system-health.tsx` (243 :
`CHECKS`, `HealthTile`, `indice`, `QueueMetric`) ; API `HealthcheckController` →
`HealthcheckService::snapshot()` (cache de **60 s**, `HealthcheckService.php:85`), 15 sondes
(`probe()`, `:135-171`). Tickets : TCK-364, TCK-505, TCK-600, TCK-2129, TCK-2131.

**Rôle business.** C'est la première question de toute astreinte : « est-ce nous ? ». Une panne vue ici
avant qu'une agence appelle, c'est un loyer encaissé à l'heure, un SMS de code qui part, une confiance
gardée. Pour le `support`, c'est la page qui dit si la plainte d'une personne vient de son téléphone ou
de la plateforme.

**Fonctions existantes : à garder**

- H1 « Healthcheck », sous-titre « Dépendances, queues et échecs jobs avec rafraîchissement
  automatique. » ; **relecture toutes les 30 s** (`refetchInterval`, `:94`).
- **État général** : pastille du pire état de toutes les sondes (« OK », « Dégradé », « En panne »)
  (`:113-118`), cohérente avec les tuiles depuis TCK-2129 (une tuile par sonde, gardée par
  `HealthcheckTuilesConcordanceTest` côté API).
- **15 tuiles** dans l'ordre des sondes : Base de données, Cache, Stockage, Médias, E-mail, SMS,
  WhatsApp, Recherche, Files de jobs, Workers, Planificateur, Mandataires de confiance, Webhook Lemon
  Squeezy, Clé des refus du Radar, Fournisseurs d'IA. Chaque tuile : icône, libellé, pastille d'état
  (vert, ambre, rouge ; neutre si la sonde n'a pas de statut, `:174`), **indice** (message d'erreur,
  motif traduit — « Aucun envoi réel (pilote de test) » —, pilote, valeur, ou latence formatée, `:211-226`)
  et **heure de la sonde** (« Sondé à 3 déc. 2026, 01:38:01 », TCK-600). Grille 2 / 3 / 5 colonnes.
- **Quatre chiffres de la file** : En attente, En cours, Plus longue attente (s), Échecs 24 h ; ce
  dernier rouge s'il est non nul, et **lien vers `/system/jobs`** (`:145-152`).
- États : squelette par tuile ; erreur avec « Réessayer » si aucune donnée (`:99-107`) ; une erreur
  après une première lecture garde l'affichage précédent.
- **Données reçues et non montrées** (à garder pour la refonte) : le détail **par file** de la sonde
  `queue` (âge de la plus ancienne, statut par file) et de `workers` (dernier battement par file)
  (`HealthcheckService.php:354-413`).

**Ce que voit chaque niveau** : les trois niveaux voient la page entière, à l'identique
(`system_health-viewer-bureau.png`), **lien « Échecs 24 h » compris**.

**Ce qui marche**

- **Une sonde par service et l'état général cohérent** : TCK-2129 a fermé le « En panne » sans tuile
  rouge. La relecture automatique est la bonne pour une page qu'on garde ouverte pendant un incident.
- **Les motifs sont traduits** (« Aucun envoi réel (pilote de test) ») : on ne lit plus `log` ou `miss`.
- **Chaque sonde est datée** : un « OK » d'il y a une heure ne passe pas pour un « OK ».

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | tous, bureau et téléphone | **La page ne répond pas à « qu'est-ce qui ne va pas ? ».** Le verdict est une pastille de 12 px (« État général : Dégradé ») qui ne nomme **ni le service ni depuis quand**. Le service en cause est la 5ᵉ tuile sur 15, de même poids que les autres, et son explication est **coupée** à 1440 (« Aucun envoi réel (pilote de test) · Son… », `system_health-super-bureau.png`) comme à 390 (« Aucun envoi réel (pilote … »). Au téléphone, 15 tuiles en deux colonnes font 1 634 px de contenu (`system_health-super-tel-mesure.png`) : il faut lire quinze cartes pour en trouver une. |
| P1 | `viewer`, `support` | **« Échecs 24 h » est un lien vers une page fermée** (`system-health.tsx:151`, `href="/super-admin/system/jobs"`) : le `viewer` arrive sur « Jobs en échec 0 » et une erreur (§ 3). |
| P2 | tous | **Rien ne mène d'un service en faute à ce qu'on peut faire.** Planificateur en panne → l'onglet Planificateur ; files à l'arrêt → Tâches en échec ; fournisseurs d'IA → la page IA ; e-mail → Intégrations ou la configuration : aucune tuile n'est un lien (seul « Échecs 24 h » en est un). |
| P2 | tous | **La même heure, quinze fois, et aucune autre.** « Sondé à 3 déc. 2026, 01:38:01 » se répète sur chaque tuile (une seule sonde les produit toutes, `snapshot()`), mange la moitié de l'indice, et la page ne dit ni « à jour à 01:38 », ni « depuis quand » un service est dégradé, ni comment relancer les sondes (l'instantané est gardé 60 s, aucun bouton ; `refresh()` n'est appelé que par la commande planifiée `ProbeHealth`). |
| P2 | `viewer`, `support` | **Le message d'exception brut part à tous les niveaux.** Une sonde en échec rend `$e->getMessage()` (jusqu'à 300 caractères, `HealthcheckService.php:522`), affiché tel quel (« Erreur : … »). C'est de l'anglais technique pour un associé ou un comptable, et cela peut nommer un hôte, un port ou un pilote d'infrastructure. |
| P2 | tous | **Les chiffres de la file sont orphelins.** « En attente 4 · En cours 0 · Plus longue attente (s) 1 » ne disent pas quelle file, ni à partir de quand c'est anormal ; le détail par file est reçu et jeté ; une attente en **secondes brutes** (« 1 », ou « 5 400 ») au lieu de « 1 h 30 ». |
| P3 | libellés | « Healthcheck » (H1, et « Santé » dans la colonne), « queues », « échecs jobs », « Files de jobs », « Workers », « Échecs 24h », « Mandataires de confiance », « Webhook Lemon Squeezy » ; `<title>` générique « Takussan — Immobilier au Sénégal » (page cliente sans `generateMetadata`). |

**Proposition — bureau** *(onglet « État » de Santé)*

```
┌─ Santé ────────────────────────────────────────────── à jour à 14:02 · [Relancer les sondes] ┐
│ [État] [Tâches en échec ③] [Planificateur]                                                     │
├───────────────────────────────────────────────────────────────────────────────────────────────┤
│ ⚠ 1 service dégradé : SMS — délai d'envoi supérieur à 30 s, depuis 13:50 (12 min)             │
│   14 services sur 15 fonctionnent                                                             │
├─ À REGARDER ─────────────────────────────────────────────────────────────────────────────────┤
│ ● SMS          Dégradé   Délai d'envoi > 30 s · 14 % d'échecs sur 1 h   depuis 13:50  [Voir les envois ›] │
├─ FILES DE TÂCHES ─────────────────────────────────────────────────────────────────────────────┤
│ paiements  12 en attente · plus ancienne 4 min   ● notifications 3 · 20 s   ● défaut 0     │
│ Tâches en échec sur 24 h : 3  [Voir ›]   (lien seulement pour le super-admin)                │
├─ TOUT LE RESTE FONCTIONNE ───────────────────────────────────── [Tout déplier] ─────────────┤
│ Données : Base ✓ 16 ms · Cache ✓ · Stockage ✓ · Médias ✓ · Recherche ✓                     │
│ Envois : E-mail ✓ · WhatsApp ✓       Traitement : Files ✓ · Traitement en arrière-plan ✓ · Planificateur ✓ │
│ Configuration : Mandataires ✓ · Paiement Lemon Squeezy ✓ · Clé du Radar ✓ · Fournisseurs d'IA ✓ │
└───────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Un verdict en phrase** en tête : quel service, quoi, **depuis quand** (ticket API : la date de
  passage à l'état courant n'est pas gardée aujourd'hui), combien fonctionnent.
- **Ce qui ne va pas, déplié ; ce qui va, replié** en quatre domaines (Données, Envois, Traitement,
  Configuration), une ligne par domaine.
- **Une seule heure** (« à jour à 14:02 »), et **« Relancer les sondes »** pour le `super_admin`
  (ticket API : une route qui appelle `refresh()`).
- **Chaque service en faute porte son lien**, filtré par geste.
- Le **message brut** d'une exception n'est montré qu'au `super_admin`, replié (« Détail technique ») ;
  les autres niveaux lisent le motif traduit.

**Approches de maquette** *(bureau 1440 ; téléphone 390 conçu pour A, § 5)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — « Ce qui ne va pas d'abord »** *(recommandée)* | Verdict en phrase ; services en faute dépliés avec motif, « depuis » et lien ; files de tâches par file ; services sains repliés par domaine ; une heure, « Relancer » | Répond en une lecture ; le même ordre au téléphone ; rien de coupé | Ticket API : « depuis » par service, route de relance |
| **B — Tuiles groupées par domaine** | Quatre blocs (Données, Envois, Traitement, Configuration) de tuiles, la tuile en faute pleine largeur en tête de son bloc | Proche de l'existant ; vue d'ensemble « mur de supervision » | 15 tuiles restent à parcourir au téléphone ; le verdict reste à lire dans les blocs |
| **C — Table dense des services** | Une ligne de 40 px par service : service, état, détail, depuis, sondé ; tri par gravité | La plus compacte au bureau ; se trie et se filtre | Moins lisible au téléphone ; le sain et le malade ont la même hauteur |

**Recommandation : A** (décision 2).

**Ambition** : **l'incident a sa ligne de vie.** « SMS dégradé depuis 13:50 · alerte envoyée à
13:52 à Mariama Diallo · vu à 13:55 · revenu à 14:20 » : la santé, les alertes (famille 08, § 3) et
le journal d'audit racontent le même incident au même endroit.

---

## 3. Santé › Tâches en échec — `/system/jobs`

Code : `system/jobs/page.tsx` (19), `components/admin/super/failed-jobs.tsx` (352 : `FailedJobsConsole`,
`FailedJobDetailDialog`) ; API `FailedJobController` (`admin.php:194-198`, aucun geste), `FailedJobService`
(liste coupée à 1 024 caractères). Tickets : TCK-365, TCK-2216.

**Rôle business.** Une tâche en échec, c'est un rappel de loyer non parti, une quittance non générée,
un reversement non calculé, une notification perdue. Les rejouer vite et **à bon escient** (rejouer un
encaissement deux fois coûte plus cher que ne pas le rejouer) est le geste d'astreinte qui suit la santé.

**Fonctions existantes : à garder**

- H1 « Jobs échoués », sous-titre « File de traitement : ce qui a échoué, la trace complète, et le
  rejeu. »
- Chiffre « Jobs en échec » (rouge s'il est non nul) et bouton **« Rejouer tout »** (désactivé à 0) ;
  confirmation **par phrase à retaper « REJOUER »**, avec le nombre (« au-delà de 500, l'API refuse le
  lot ») (`:194-203`, `:245-263`).
- Table paginée par 20 (`Pagination`) : **File** (queue), **Payload** (tronqué, une ligne), **Échec**
  (date et heure), actions **Détail**, **Rejouer** (une tâche), **Supprimer** (confirmation par
  « SUPPRIMER ») ; relecture toutes les 60 s (pas plus : on lit une trace) ; retour à la page 1 après un
  « Rejouer tout ».
- **Dialogue « Détail »** : file, connexion, UUID, date d'échec, **payload entier** et **exception
  entière** dans des blocs qui défilent (`max-h-64`), avertissement de l'API en sous-titre
  (`detail.data.warning`), états de chargement et d'erreur.
- **Erreur d'une action** dite sous le chiffre (et non derrière le dialogue), dialogue refermé d'abord
  (`:98-101`, `:206-213`) ; état vide « Aucun job échoué · La file de jobs tourne sans erreur. »
- API **non exploitée** : le filtre par file (`filter[queue]`, `FailedJobController.php:18`).

**Ce que voit chaque niveau** : `super_admin`, tout. `viewer` et `support` (par la carte de l'index ou la
tuile « Échecs 24 h ») : le titre, **« Jobs en échec 0 »**, le bouton « Rejouer tout » (grisé), puis un
bandeau rouge « Erreur de chargement des jobs échoués. · Réessayer » (`system_jobs-viewer-bureau.png`).

**Ce qui marche** : les deux gestes de masse sont confirmés par phrase ; le détail donne la trace
entière ; l'échec d'une action se lit au bon endroit.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `viewer`, `support` | **Un refus affiché comme un « 0 » rassurant.** Le chiffre se rend avant la lecture et vaut `meta.total ?? 0` (`failed-jobs.tsx:135`, `:192`) : un `viewer` lit « Jobs en échec 0 », un bouton « Rejouer tout », puis une erreur générique qui ne dit pas que la page lui est fermée. Sur une page de supervision, un zéro faux est pire qu'une erreur. |
| P2 | `super_admin` | **On ne sait pas quelle tâche a échoué sans ouvrir son détail.** La liste montre la file (« default ») et un **JSON brut tronqué** (« {"uuid":"…","displayName":"App\\Jobs\\Lease\\ApplyLateFeesJob",… ») ; ni le nom de la tâche en mots, ni la **première ligne de l'exception**, ni l'agence ou l'objet concernés. Cinquante échecs de la même tâche font cinquante lignes : aucun regroupement par type, aucun filtre (le filtre par file de l'API n'est pas branché). |
| P2 | `super_admin` | **« Rejouer » une tâche part au clic, sans confirmation** (`failed-jobs.tsx:165-174`), alors que « Rejouer tout » et « Supprimer » demandent une phrase. Une tâche d'argent (frais de retard, reversement) rejouée par erreur s'applique une seconde fois. La page ne dit pas non plus quelles tâches sont **sûres à rejouer** (idempotentes) et lesquelles ne le sont pas. |
| P2 | téléphone | **Les actions sont hors de l'écran** : la table à quatre colonnes (dont un JSON) défile dans sa boîte, « Détail », « Rejouer » et « Supprimer » sont à droite, hors champ (`system_jobs-super-tel.png`, état vide ; lu au code pour les lignes). C'est la page que l'alerte « rafale d'échecs » ouvre au téléphone. |
| P3 | libellés | « Jobs échoués », « Jobs en échec », « Payload », « Queue », « Rejouer tout », « Aucun job échoué », « La file de jobs » ; l'erreur d'une action se ferme par un bouton nommé « Fermer » posé dans un composant d'erreur prévu pour « Réessayer » (`:206-212`). |

**Proposition — bureau** *(onglet « Tâches en échec » de Santé, `super_admin` seul)*

```
┌ [État] [Tâches en échec ③] [Planificateur] ───────────────────────────────────────────────────┐
│ 3 tâches en échec · 2 types · plus ancienne il y a 47 min           [Rejouer les 3…] (phrase) │
│ File : [Toutes ▾]                                                                            │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ ▸ Frais de retard sur les baux (ApplyLateFees)  2 échecs · file paiements · dernier 13:58    │
│     « Le bail #… n'a plus de locataire actif » · ⚠ Non sûre à rejouer : s'applique une fois     │
│ ▸ Résumé des notifications                      1 échec · file notifications · 13:15  [Rejouer…] │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
                                        panneau à droite : nom, file, quand, objet, exception
                                        (première ligne, puis trace repliée), payload replié,
                                        [Rejouer…] [Supprimer…]
```

**Approches de maquette** *(bureau 1440 ; téléphone 390 conçu pour A, § 5)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Groupées par type, détail en panneau** *(recommandée)* | Une ligne par type de tâche (nom lisible, nombre, file, dernier échec, première ligne d'exception, mention « sûre / non sûre à rejouer ») ; dépliée, ses échecs ; panneau latéral de détail ; « Rejouer » confirmé | Une rafale se lit comme une ligne ; on sait quoi rejouer sans ouvrir de trace | Le nom lisible et la « sûreté » de chaque tâche sont à déclarer (ticket API léger : un catalogue des tâches) |
| **B — Liste à plat lisible** | Une ligne par échec : nom de la tâche, file, quand, première ligne d'exception ; panneau de détail | Peu de changement d'API (nom extrait du payload) | Une rafale de 50 fait 50 lignes |
| **C — Correctif minimal** | Table actuelle, payload remplacé par le nom de la tâche, confirmation sur « Rejouer » | Petit | Ni regroupement ni sûreté |

**Recommandation : A** (décision 3).

---

## 4. Santé › Planificateur — `/system/scheduler`

Code : `system/scheduler/page.tsx` (19), `components/admin/super/scheduler.tsx` (117 :
`ScheduledTaskTable`, `libelleTache`, `TONS`) ; API `SchedulerController` → `ScheduledTaskInspector::all()`
(lit `scheduled_task_runs`). Tickets : TCK-383, TCK-801, TCK-1116.

**Rôle business.** Toute la mécanique du produit qui ne se voit pas : expiration des réservations,
renouvellement des abonnements, rappels de loyer et de factures, frais de retard, reversements, purges
légales (exports, archives, comptes à effacer). Une tâche qui ne tourne plus, c'est un rappel de loyer
qui ne part plus **sans que rien ne casse**. Le `viewer` y a accès : c'est sa preuve que « la machine
tourne ».

**Fonctions existantes : à garder**

- H1 « Scheduler », sous-titre « Tâches planifiées et dernières exécutions connues. » ; section
  « Tâches planifiées · Dernières exécutions observées par le scheduler Laravel. »
- Table de **72 tâches** (relevé du 2026-12-03), triées par nom : **Tâche** (nom de classe
  `App\Jobs\Lease\ApplyLateFeesJob`, ou commande `artisan account:execute-deletions`, débarrassée du
  chemin du binaire PHP, `:35-38`), **Dernier run** (date et heure), **Statut** de la **dernière**
  exécution (Terminée, Échouée, Ignorée, En cours ; une valeur inconnue s'affiche brute, `:22-27`),
  **Durée moyenne** sur 7 jours (« — » = pas de mesure, jamais « 0 », TCK-801).
- Relecture toutes les 30 s ; squelette ; état vide « Aucune tâche… ».

**Ce que voit chaque niveau** : les trois niveaux, la même table.

**Ce qui marche** : le statut est celui de la **dernière** exécution (pas un agrégat alphabétique,
`ScheduledTaskInspector.php`) ; la durée moyenne ne se dilue pas sur tout l'historique.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | tous | **La page ne peut pas dire qu'une tâche est en retard ou ne tourne plus.** Elle ne liste que les tâches **déjà exécutées** (`scheduled_task_runs`) ; `next_due_at` vaut toujours `null` (`ScheduledTaskInspector.php`, `'next_due_at' => null`) et aucune cadence attendue n'est connue. Une tâche quotidienne arrêtée depuis une semaine garde « Terminée » et sa date ancienne au milieu de 71 autres ; une tâche jamais lancée n'existe pas. C'est précisément la panne silencieuse que cette page devrait montrer. |
| P2 | tous | **72 lignes en noms de code, sans ordre utile.** `App\Jobs\Billing\RenewAgencySubscriptionPeriods`, `account:prune-consent-proofs` : ni nom en français, ni domaine (Baux, Facturation, Réservations, Radar, Conformité), ni tri par état ; une tâche échouée est à chercher parmi 72. L'historique existe (31 exécutions échouées en base) mais seul le dernier statut est lisible : une tâche qui échoue un jour sur deux paraît saine un jour sur deux. |
| P2 | tous | **Une lecture en échec se lit « aucune tâche »** : l'état vide est rendu dès que la requête n'est plus en chargement, erreur comprise (`scheduler.tsx:98-112`). |
| P2 | téléphone | **La colonne « Statut » est hors de l'écran** : à 390, le nom de classe occupe la largeur et la date déborde (`system_scheduler-super-tel.png`) ; l'état, seule information utile au téléphone, demande de faire défiler la table de côté. |
| P3 | libellés | « Scheduler » (H1, et « Planificateur » dans la colonne), « Dernier run », « scheduler Laravel » ; « Durée moyenne » sans « sur 7 jours » ; `<title>` générique. |

**Proposition — bureau** *(onglet « Planificateur » de Santé, ouvert aux trois niveaux)*

```
┌ [État] [Tâches en échec] [Planificateur] ────────────────────────────────────────────────────┐
│ 72 tâches · ⚠ 1 en retard · ✗ 1 en échec · 70 à l'heure      [Toutes] [À regarder] [Baux] [Argent]… │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ TÂCHE                          DOMAINE      CADENCE        DERNIÈRE      PROCHAINE   ÉTAT     │
│ Rappels de loyer               Location     chaque jour 08:00  hier 08:00  — (en retard de 6 h) ⚠ │
│ Frais de retard                Location     chaque jour 02:00  02:00 ✗     demain 02:00  Échouée │
│ Expiration des réservations    Réservations toutes les 30 min  13:30 ✓     14:00         À l'heure│
└──────────────────────────────────────────────────────────────────────────────────────────────┘
  ligne dépliée : les 7 derniers passages (✓ ✓ ✗ ✓ ✓ ✓ ✓), durée moyenne 70 ms, nom technique en petit
```

**Approches de maquette** *(bureau 1440 ; téléphone 390 conçu pour A, § 5)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — « À l'heure, en retard, en échec »** *(recommandée)* | Compte en tête ; filtres « À regarder » et par domaine ; colonnes nom lisible, domaine, cadence, dernière, prochaine, état (dont **En retard**) ; ligne dépliée sur les 7 derniers passages | Montre la panne silencieuse ; se lit par domaine métier | Ticket API : cadence et prochaine exécution (lues dans la planification), historique court, nom et domaine de chaque tâche |
| **B — Groupée par domaine** | Blocs Location, Facturation, Réservations, Radar, Conformité, Système ; échecs en tête de chaque bloc | Lecture métier ; utile au `viewer` | Sans « prochaine », toujours aveugle au retard |
| **C — Correctif minimal** | Table actuelle, statut en 2ᵉ colonne, tri « échecs d'abord », filtre « En échec », erreur ≠ vide | Petit, sans API | Ne voit ni retard ni tâche arrêtée |

**Recommandation : A** (décision 4), C en attendant l'API.

---

## 5. Santé, la page à trois onglets — bureau et téléphone

Cadre retenu (7a ; ADR-0142 § 4 ; TCK-3037 AC5) : une entrée **« Santé »** dans la colonne Plateforme
(avec le point d'état), trois onglets `SousNavigation` qui sont trois routes : **État**
(`/system/health`), **Tâches en échec** (`/system/jobs`, compteur, `super_admin` seul), **Planificateur**
(`/system/scheduler`, point si une tâche est en retard ou en échec). Le `viewer` et le `support` voient
État et Planificateur. `/system` redirige vers État.

**Le point d'état de la colonne et de l'onglet du téléphone.** Il doit dire **la même chose** que le
verdict de l'onglet État : rouge si un service est en panne, ambre s'il est dégradé, absent sinon.
Aujourd'hui l'environnement local est « dégradé » en permanence (e-mail en pilote de test) : un point
toujours allumé ne signale plus rien. → **Ambition** : un état « connu et accepté » (« E-mail : pilote de
test, accepté par Mariama Diallo jusqu'au déploiement ») qui éteint le point sans cacher la ligne.

**Proposition — téléphone** *(geste urgent, conçu ; onglet « Santé » de la barre du `super_admin` et du
`viewer`, ADR-0142 § 1)*

```
┌──────────────────────────────────┐
│ Santé                    🔍   ⋯  │  56
│ État · Tâches en échec ③ · Planif.│  onglets collés sous l'en-tête
├──────────────────────────────────┤
│ ⚠ SMS dégradé                    │  verdict, 1 carte
│   délai > 30 s · depuis 13:50    │
│   14 services sur 15 fonctionnent│
│                                  │
│ À REGARDER                       │
│ ● SMS · Dégradé · 13:50        › │  lignes de 56 px
│ ● Tâches en échec : 3          › │  (super-admin seul)
│                                  │
│ FILES        paiements 12 · 4 min│  2 × 2
│              notifications 3     │
│ Tout le reste fonctionne (13)  ▾ │
│ à jour à 14:02                   │
├──────────────────────────────────┤
│ Accueil Modération KYC ●Santé Menu│
└──────────────────────────────────┘
```

- **Tâches en échec au téléphone** : une ligne de 64 px par type (nom, nombre, il y a 12 min), touchée
  → feuille de détail (première ligne d'exception, quand, objet ; trace repliée) avec **« Rejouer cette
  tâche »** confirmé (« Rejouer « Résumé des notifications » ? Elle repartira tout de suite. ») si la
  tâche est sûre ; **« Tout rejouer » et « Supprimer » restent au bureau**.
- **Planificateur au téléphone** : lignes de 56 px (nom lisible, état en pastille **à droite, toujours
  visible**, dernière exécution dessous), filtre « À regarder » par défaut quand il y a quelque chose.
- **`viewer` au téléphone** : État et Planificateur, sans lien vers les tâches en échec (une ligne
  « 3 tâches en échec sur 24 h » non cliquable, ou rien : décision 2).

**Approches de maquette (la page entière)** : celles des §§ 2 à 4 ; la maquette montre les trois onglets
dans une même page `f13-sante`, avec les états : nominal, **incident** (SMS dégradé, 3 tâches en échec, 1
tâche en retard), tout va bien, chargement, lecture en échec, `viewer` (deux onglets).

---

## 6. Maintenance — `/system/maintenance`

Code : `system/maintenance/page.tsx` (45), `components/admin/super/maintenance.tsx` (191 :
`MaintenanceScheduler`, `Segmented`) ; API `MaintenanceController` (`admin.php:273-275`, aucun geste).
Tickets : TCK-218, TCK-292, TCK-572, TCK-2216.

**Rôle business.** Prévenir avant de couper : un bandeau la veille d'un déploiement, une lecture seule
pendant une migration, une fermeture totale en cas d'incident grave. Mal utilisée, elle ferme Takussan à
toutes les agences et à tous les visiteurs. C'est le geste le plus lourd de la console.

**Fonctions existantes : à garder**

- H1 « Mode maintenance », sous-titre « Programmez une fenêtre, prévenez les utilisateurs et gardez le
  contrôle depuis la console. »
- **État courant** : « Aucune fenêtre programmée. », ou « Active » / « Programmée », le message FR, la
  plage (« du … au … »), le mode ; bouton **« Annuler la fenêtre »** (rouge) seulement s'il y a une
  fenêtre ; erreur d'annulation sous le bouton (`:74-102`).
- **Programmer une fenêtre** : Début et Fin (`DateTimePicker`, début ≥ maintenant, fin ≥ début) ;
  **Mode** en boutons bascule : Bandeau, Lecture seule, Hors ligne ; **Sévérité** : Info, Planifiée,
  Interruption ; **Message FR** (prérempli « Maintenance planifiée. Certaines actions peuvent être
  indisponibles. »), **Message EN** (prérempli), **Message WO** (vide) ; aperçu du bandeau (message FR)
  ; « Programmer » désactivé tant que les dates ou le message FR manquent (`:104-153`).
- Le bandeau est prévenu **30 min** avant le début (`banner_lead_minutes: 30`, en dur, `:54`) ;
  invalidation du statut public (`maintenance-status`) après chaque geste.

**Ce que voit chaque niveau** : `super_admin`, tout. `viewer` et `support` (par l'index) : le titre puis
« Erreur de chargement. Accès réservé aux super-administrateurs. · Réessayer ».

**Ce qui marche** : la contrainte de dates, le message prérempli dans la langue de **chaque champ**
(TCK-292), l'annulation proposée seulement quand il y a quelque chose à annuler.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `super_admin` | **Fermer la plateforme part au clic.** « Programmer » en mode **Hors ligne** envoie la fenêtre sans récapitulatif, sans confirmation et sans second facteur (`maintenance.tsx:149`) ; « Annuler la fenêtre » aussi (`:93`). Aucun écran ne dit « Takussan sera fermé à tous les visiteurs et à toutes les agences jeudi de 22:00 à 23:00 ; un bandeau les préviendra dès 21:30 ». Les réglages de la plateforme, eux, exigent le second facteur (`platform-settings.tsx:84`). |
| P2 | `super_admin` | **Les modes ne disent pas ce qu'ils font.** « Lecture seule » : qui ne peut plus quoi (paiements ? messages ? publication ?) ; « Hors ligne » : la console reste-t-elle ouverte ? « Sévérité » × « Mode » font neuf combinaisons sans explication. L'aperçu ne montre que le texte FR dans un bandeau d'avertissement, pas ce que voit un visiteur dans chaque mode. |
| P2 | `super_admin` | **Pas de mémoire.** Aucune fenêtre passée, aucun auteur (« programmée par Mariama Diallo le 21 nov. »), le délai de prévenance (30 min) est fixe et invisible ; l'état courant ne montre que le message FR. |
| P2 | `viewer`, `support` | **Page ouverte par l'index, puis refus en rouge** (« Accès réservé aux super-administrateurs. » sous « Erreur de chargement. »). Le `viewer`, qui pourrait légitimement savoir **qu'une maintenance est programmée**, ne le lit nulle part (l'accueil de la famille 08 en a le bandeau). |
| P3 | libellés | « Mode maintenance », « Message FR / EN / WO » ; le champ wolof invite à « La même annonce, traduite en wolof » alors que le wolof est en pause (une clé neuve porte le français) : le laisser vide envoie un bandeau vide aux visiteurs en wolof ? (à vérifier côté API : repli sur le français ou non). |

**Téléphone** : lisible (`system_maintenance-super-tel.png`), formulaire empilé. Programmer une fermeture
au téléphone n'est pas un geste à encourager ; **annuler** une fenêtre l'est (un déploiement fini plus
tôt, une fermeture déclenchée par erreur) : décision 5.

**Proposition — bureau**

```
┌─ Maintenance ──────────────────────────────────────────────────────── [Programmer une maintenance] ┐
│ ● Aucune maintenance en cours ni programmée                                                       │
│   ou : ⚠ Programmée · Hors ligne · jeudi 26 nov. 22:00 → 23:00 · bandeau dès 21:30                 │
│        par Mariama Diallo le 23 nov.  [Voir ce que verront les visiteurs] [Annuler la maintenance…] │
├─ HISTORIQUE ───────────────────────────────────────────────────────────────────────────────────┤
│ 12 nov. 22:00-22:40 · Lecture seule · Ibrahima Fall · terminée                                    │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
Dialogue « Programmer » en trois temps : 1. Quand (début, fin, prévenir à l'avance : 30 min ▾)
2. Ce qui s'arrête (trois cartes de mode, chacune avec sa phrase : « Bandeau : tout fonctionne, un message
s'affiche » · « Lecture seule : on consulte, on ne paie ni ne publie » · « Hors ligne : le site et
l'application sont fermés ; la console reste ouverte ») 3. Le message (FR, EN ; aperçu réel par mode)
→ Récapitulatif + second facteur : « Fermer Takussan jeudi de 22:00 à 23:00 ».
```

**Approches de maquette** *(bureau 1440 ; téléphone 390 lisible, avec « Annuler » si 5a)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — État en tête, programmation en dialogue guidé** *(recommandée)* | Carte d'état (aucune / programmée / active) avec auteur et « Annuler… » confirmé ; historique ; dialogue en trois temps avec modes expliqués, aperçu par mode, récapitulatif et second facteur | Le geste lourd devient délibéré ; la page dit d'abord l'état | Ticket API : historique et auteur des fenêtres, délai de prévenance réglable, second facteur sur la route |
| **B — Formulaire actuel, sécurisé** | Mise en page actuelle, modes expliqués, aperçu par mode, confirmation au récapitulatif | Petit, sans API d'historique | La page reste un formulaire ; l'état et l'histoire restent pauvres |
| **C — Maintenance dans Santé** | Un 4ᵉ onglet « Maintenance » de Santé | Tout l'exploitation à un endroit | Contredit 7a (la maintenance est un geste, pas un état) |

**Recommandation : A** (décisions 5 et 6).

---

## 7. Paramètres › Plateforme — `/settings`

Code : `settings/page.tsx` (68), `components/admin/super/platform-settings.tsx` (336 : `SettingsSection`,
`SettingField`, `IntegerListInput`, `validateSection`) ; API `PlatformSettingController`
(`admin.php:254-255`), catalogue `Domain/Settings/EditablePlatformSettings.php` (**27 clés**, 7
catégories). Tickets : TCK-292, TCK-600, TCK-648/651 (ADR-0065), TCK-1203, TCK-2525, TCK-2979.

**Rôle business.** Les règles du jeu de toute la plateforme : devises acceptées, durée des sessions des
opérateurs, crédits de bienvenue, mise en avant (prix, durée, réservations, remboursement si suspension),
relances de factures impayées, plafond de révision des loyers, pénalités, frais de retard, Radar, plafond
d'IA par agence. **Chaque valeur touche toutes les agences à la fois**, souvent leur argent.

**Fonctions existantes : à garder**

- H1 « Paramètres plateforme », sous-titre « Réglez les devises et la durée des sessions opérateur.
  Seuls les paramètres qu'un code lit figurent ici. » ; bandeau d'avertissement « Les paramètres marqués
  comme sensibles peuvent nécessiter un redémarrage de queue ou un vidage de cache applicatif. »
- **Sept sections** dans l'ordre `categoryOrder` : Devises, Limites techniques, Crédits et mise en avant,
  Location, CRM, Radar, IA (`:32`) ; une section n'apparaît que si elle a des clés. Chaque section :
  titre, avertissement « redémarrage » si une clé l'exige, **Réinitialiser** (revenir au dernier
  enregistré) et **Enregistrer** (désactivés sans changement ou si la saisie est invalide).
- Chaque clé : **libellé et phrase traduits** côté front (TCK-600), champ selon le type — liste
  (options traduites, TCK-2525), choix multiples en boutons bascule (XOF toujours coché et non
  décochable), entier, décimal (vide = « aucun plafond » quand la clé l'admet, virgule acceptée,
  ADR-0135), interrupteur « Activé / Désactivé », liste d'entiers « 3, 7, 15 » ; équivalent en F CFA du
  plafond d'IA en dollars (TCK-2979) ; colonne de droite « Valeur par défaut » ou « Modifié par … le … ».
- Validations avant envoi (XOF requis, liste d'entiers) ; **second facteur** exigé à l'enregistrement,
  rejoué après la preuve (TCK-1203) ; « Enregistré » après succès ; erreur sous la section.

**Ce que voit chaque niveau** : `super_admin`, tout (3 294 px au bureau, `settings-super-bureau-bas.png`).
`viewer` et `support` : titre, bandeau d'avertissement, puis « Erreur de chargement. Accès réservé aux
super-administrateurs. »

**Ce qui marche** : le catalogue fermé (seules les clés qu'un code lit), les phrases de chaque clé, les
bornes dites dans la phrase (« de 15 à 1440 »), le second facteur, l'auteur de la dernière modification.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | `super_admin` | **On enregistre sans voir ce qu'on change.** « Enregistrer » envoie toute la section sans récapitulatif « avant → après » ni phrase d'effet (« les relances partiront à J+3, J+7, J+15 pour toutes les agences qui n'ont pas leur propre réglage »). Les clés d'argent (frais de retard, plafond de révision, remboursement d'une mise en avant) ont le même geste que la durée d'une session. |
| P2 | `super_admin` | **Sept enregistrements pour une page.** Chaque section a son bouton ; modifier deux sections demande deux enregistrements, et rien ne prévient d'une modification non enregistrée quand on quitte la page ou qu'on enregistre la voisine. La page fait 3 294 px sans sommaire. |
| P2 | page | **Ce que la page dit d'elle-même est faux.** Le sous-titre ne parle que de « devises et durée des sessions » pour sept catégories ; le bandeau parle de « paramètres marqués comme sensibles » alors qu'aucune clé n'est marquée (seule une phrase de section le dit, `:102-107`). « Réinitialiser » annule la saisie, il ne revient pas à la valeur par défaut, qui n'est jamais affichée une fois la valeur modifiée. |
| P2 | `viewer`, `support` | Titre, bandeau, puis refus en rouge (par l'index). |
| P3 | libellés | « Paramètres plateforme », « redémarrage de queue », « vidage de cache applicatif », « Limites techniques ». |

**Proposition — bureau** *(onglet « Plateforme » de Paramètres)*

- **Un sommaire collant** des sept catégories à gauche (ancres, compteur de modifications par
  catégorie), les sections à droite.
- **Une barre d'enregistrement unique**, collante en bas : « 3 modifications · [Annuler] [Vérifier et
  enregistrer…] » ; le dialogue liste **avant → après** avec la phrase d'effet de chaque clé, puis le
  second facteur.
- Chaque clé montre sa **valeur par défaut** quand elle est modifiée (« par défaut : 480 ») et un lien
  « Revenir au défaut ».
- Bandeau supprimé ; la clé qui exige un redémarrage porte sa propre mention.

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Sommaire, une seule barre, récapitulatif** *(recommandée)* | Sommaire à gauche ; sections ; barre collante ; dialogue avant → après + second facteur | Un seul geste, délibéré ; on se repère dans 27 clés | Change le contrat d'envoi (tout en un `PATCH`, déjà le cas côté API : `patchPlatformSettings(draft)`) |
| **B — Sections actuelles + récapitulatif** | Un enregistrement par section, chacun avec avant → après | Petit | Sept gestes ; pas de garde de sortie |
| **C — Une catégorie à la fois** | Sous-onglets internes par catégorie | Pages courtes | Un 3ᵉ niveau d'onglets sous `SousNavigation` |

**Recommandation : A.**

---

## 8. Paramètres › Fonctions activables — `/feature-flags`

Code : `feature-flags/page.tsx` (54), `components/admin/super/feature-flags.tsx` (202 :
`FeatureFlagTable`, `FeatureFlagSegmentDialog`, `SessionOverrideToggle`) ; API `FeatureFlagController`
(`admin.php:277-279`). Tickets : TCK-600, TCK-1125, TCK-1176, TCK-1203, TCK-2216.

**Rôle business.** Ouvrir une fonction à une partie des agences avant tout le monde (filigrane des
médias, espace créé automatiquement pour un propriétaire, mandat du Radar), la couper si elle pose
problème, l'essayer soi-même avant de l'ouvrir.

**Fonctions existantes : à garder**

- H1 « Feature flags », sous-titre « Contrôlez les rollouts globaux, par segment et par override de
  session. » ; table **Flag** (clé, cliquable : ouvre la configuration, utile au téléphone), **État**
  (Activé / Désactivé), **Segments** (« 30 % » ou « Global »), actions **Tester** (bascule pour soi seul,
  « Vous testez » quand actif ; second facteur ; erreur sous le bouton) et **Configurer**.
- Dialogue « Configurer <clé> » : bouton « Activé globalement / Désactivé globalement », **Rôles ciblés**
  (texte libre, exemple `agency_admin,agent`), **Rollout %** (0-100) ; les **agences** ciblées déjà posées
  sont renvoyées telles quelles, faute de champ (TCK-1125) ; second facteur ; erreur dans le dialogue
  (`feature-flags-super-bureau-dialogue.png`).
- État vide « Aucun drapeau en service · Un drapeau n'apparaît ici qu'avec le code qui le lit… ».
- Relevé : 3 drapeaux (`media_watermark`, `host_auto_space`, `radar_mandate`).

**Ce que voit chaque niveau** : `super_admin`, tout ; `viewer` et `support`, refus en rouge.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | `super_admin` | **Une clé de code, aucune phrase.** « media_watermark », « host_auto_space », « radar_mandate » : la page ne dit ni ce que fait le drapeau, ni ce que voit une agence quand il est activé. TCK-600 a retiré le libellé de l'API sans le remettre côté front (`feature-flags.tsx:37-46`). |
| P2 | `super_admin` | **« Vous testez » sans avoir rien testé.** Sur `host_auto_space`, le bouton est plein « Vous testez » à l'arrivée (`feature-flags-super-bureau.png`) : il lit `enabled_for_me`, l'état **évalué** pour l'opérateur (`FeatureFlagController.php:32`), qui est vrai dès que le drapeau est activé pour tous. Le presser envoie une bascule de session qui le **coupe pour soi** (`:180`). Le libellé dit l'inverse de ce qu'il fait. |
| P2 | `super_admin` | **On cible sans voir qui.** Rôles en identifiants techniques séparés par des virgules ; agences ciblées **invisibles** (conservées mais jamais montrées) ; « Rollout % » à 0 sur un drapeau désactivé sans dire ce que « 0 % activé » signifie ; la colonne « Segments » dit « Global » pour un drapeau ciblé par rôle. La bascule globale, qui touche toutes les agences, part sans récapitulatif (« Activer le filigrane pour toutes les agences ? »). |
| P2 | téléphone | Les actions (Tester, Configurer) sont hors de l'écran ; la clé reste cliquable, mais rien ne l'indique (`feature-flags-super-tel.png`). Lisible suffit ici. |
| P3 | libellés | « Feature flags », « rollouts », « segment », « override de session », « Flag », « Global ». |

**Proposition — bureau** *(onglet « Fonctions activables » de Paramètres)*

```
FONCTION                                  OUVERTE À                          POUR VOUS
Filigrane sur les photos                  ○ Personne                         [Essayer pour moi]
  Les photos publiées portent le logo de l'agence.
Espace créé pour un propriétaire          ● Tout le monde                    Active
Mandat du Radar                           ◐ 30 % des agents · Dakar Immo     [Essayer pour moi]
                                                                    [Régler…] à chaque ligne
```

- Libellé et phrase par drapeau (clés de traduction, comme les paramètres) ; la clé technique en petit.
- « Ouverte à » en phrase : Personne, Tout le monde, ou « 30 % des agents · Dakar Immo ».
- « Pour vous » sépare **l'essai personnel** de l'état général.
- Dialogue : interrupteur général, **rôles en cases** (Administrateur d'agence, Agent…), **agences** en
  sélecteur avec jetons, pourcentage en curseur, et un **résumé** « Ouverte à 30 % des agents de
  Dakar Immo et Thiès Properties » avant « Enregistrer… » (second facteur).

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Une phrase par fonction, portée en clair** *(recommandée)* | Table : fonction (libellé + phrase), ouverte à (phrase), pour vous ; dialogue à cases, jetons d'agences, résumé | On sait ce qu'on ouvre et à qui | Libellés à écrire par drapeau (front) ; liste des rôles à exposer (ou figée côté front) |
| **B — Cartes par fonction** | Une carte par drapeau avec interrupteur, portée et essai | Lisible à 3 drapeaux | Ne tient pas à 20 ; l'interrupteur sur carte invite au clic sans récapitulatif |

**Recommandation : A.**

---

## 9. Paramètres › Intégrations — `/integrations`

Code : `integrations/page.tsx` (104), `components/admin/super/integrations.tsx` (296 : `IntegrationCard`,
`IntegrationTestButton`, `IntegrationEditDialog`, `WebhookTrailTable`) ; API `IntegrationController`
(`admin.php:257-262`) ; table `integrations` (`agency_id`, `provider`, `credentials` chiffrées,
`is_active`, `last_used_at`, `health_status`, `last_health_check_at`, `metadata.environment`, jeton de
webhook). Tickets : TCK-505, TCK-602, TCK-1203, TCK-1270, TCK-2216, TCK-2534.

**Rôle business.** Ce sont **les comptes Wave et Orange Money des agences** : sans eux, une agence
n'encaisse pas ses loyers par la plateforme. Le super-admin vient quand une agence dit « mes paiements
ne passent plus » : il cherche **son** intégration, la teste, lit les notifications reçues du
fournisseur, remplace un identifiant.

**Fonctions existantes : à garder**

- H1 « Intégrations tierces », sous-titre « Configurez les providers de paiement, messagerie et email
  sans exposer les secrets. » ; bandeau rouge « N intégrations paiement critiques en panne » quand une
  intégration critique est en échec (`page.tsx:45`, `:54-58`).
- **Groupes par catégorie** (Paiements, Messagerie, E-mail, Stockage, Autre ; relevé : Paiements seul),
  grille 1 / 2 / 3 colonnes ; **carte** : libellé (« Orange Money »), fournisseur (`orange_money`),
  état (Sain, En échec, Désactivée, État inconnu), **deux identifiants masqués** (« api_key ••••MwWJ »),
  **Tester** (appel réel, second facteur ; « 123 ms » ou l'erreur), **Éditer**, **Webhooks**
  (`integrations-super-bureau.png`).
- Dialogue « Éditer » : champs **lus dans le schéma du fournisseur** (Client ID, Client secret, Merchant
  key, Webhook secret pour Orange Money), vides, valeur masquée en exemple ; « Les valeurs existantes
  restent masquées. Remplissez uniquement les champs à remplacer. » ; seuls les champs remplis partent ;
  second facteur (`integrations-super-bureau-editer.png`).
- Panneau « Webhooks <fournisseur> » : « Journal conservé 90 jours pour les paiements, 30 jours pour la
  messagerie. », table Événement, Statut (traduit), Payload (vue expurgée, ADR-0051 § 4), Reçu ; état
  vide ; fermeture.
- Reçu de l'API et **non affiché** : `agency_id`, `is_active`, `last_used_at`, `last_health_check_at`,
  `metadata` (dont l'environnement `sandbox`) (`types/super-admin.ts:565-578`).

**Ce que voit chaque niveau** : `super_admin`, tout ; `viewer` et `support`, refus en rouge.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `super_admin` | **On ne sait pas à quelle agence appartient une intégration.** Chaque ligne de `integrations` porte un `agency_id`, la page n'en montre rien : 4 cartes « Orange Money » et 4 cartes « Wave » identiques à l'œil (`integrations-super-bureau.png`). « Éditer » remplace les identifiants de paiement **d'une agence** sans dire laquelle ; « Tester » éprouve on ne sait quel compte. L'environnement (test ou production) et la dernière utilisation, reçus, ne sont pas affichés. |
| P2 | `super_admin` | **Le journal des notifications s'ouvre hors de la vue** : « Webhooks » rend le panneau **sous la dernière carte** (`page.tsx:93-101`), sans défilement ni repère, titré « Webhooks Orange Money » sans dire lequel des quatre (`integrations-super-bureau-webhooks.png`). La colonne « Payload » est un JSON sur une ligne. |
| P2 | `super_admin` | **La carte et le formulaire ne parlent pas des mêmes identifiants** : la carte montre `api_key` et `merchant_id` (les deux premières clés stockées, `slice(0, 2)`) ; « Éditer » demande Client ID, Client secret, Merchant key, Webhook secret. On ne peut pas vérifier ce qu'on remplace. |
| P2 | page | **La page promet ce qu'elle n'a pas** : « paiement, messagerie et email » ; seules les intégrations de paiement des agences existent. Les fournisseurs **de la plateforme** (SMS, WhatsApp, e-mail, IA, Lemon Squeezy) ne sont réglés ni lus ici : leur état est dans Santé et dans IA. |
| P2 | `super_admin` | **« Tester » donne une latence ou un message brut** (`response.data.error`) ; « État inconnu » sur les 8 cartes ne dit pas « jamais testée » ni la date du dernier contrôle (`last_health_check_at`, reçu). |
| P3 | libellés | « Intégrations tierces », « providers », « Éditer », « Webhooks », « Payload », noms de champs en anglais venus du schéma (« Client secret »), clés techniques (`api_key`). |

**Proposition — bureau** *(onglet « Intégrations » de Paramètres)*

```
┌ [Plateforme] [Fonctions activables] [Intégrations] ──────────────────────────────────────────┐
│ Comptes de paiement des agences · 8 · ⚠ 1 en échec      Agence [Toutes ▾] Fournisseur [Tous ▾] │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│ AGENCE              FOURNISSEUR    ENVIRONNEMENT  ÉTAT          DERNIER PAIEMENT   CONTRÔLÉ    │
│ Dakar Immo          Wave           Production     ● Sain        il y a 2 h         ce matin    │
│ Dakar Immo          Orange Money   Production     ✗ En échec    il y a 3 j         13:50       │
│ Keur Immo Mbour     Wave           Test           ○ Jamais testé  —                —           │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
 panneau de droite : Orange Money · Dakar Immo · Production — identifiants masqués (les mêmes noms
 que le formulaire), [Tester la connexion…] [Remplacer des identifiants…], « Notifications reçues »
 (10 dernières, statut traduit, contenu expurgé replié), lien « Voir l'agence ›»
```

- **Une table par agence**, filtrable, et un **panneau latéral** qui réunit identifiants, test et
  notifications reçues du fournisseur (le mot « webhook » en infobulle).
- Lien réciproque depuis la fiche d'agence (famille 09).
- Une ligne en tête, en lecture : « Fournisseurs de la plateforme : SMS ✓ · WhatsApp ✓ · E-mail ⚠ ·
  IA ✓ — voir Santé » (décision 8).

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Table par agence + panneau** *(recommandée)* | Table agence × fournisseur avec environnement, état, dernier paiement, dernier contrôle ; panneau identifiants, test, notifications | On trouve **l'**intégration d'une agence en un filtre ; tout est au même endroit | Ticket API léger : nom de l'agence dans la réponse ; dernier paiement par intégration |
| **B — Cartes groupées par agence** | Un bloc par agence, ses cartes dedans | Proche de l'existant | Ne tient pas à 50 agences ; le panneau de notifications reste à placer |
| **C — Sur la fiche de l'agence** | L'onglet disparaît de Paramètres ; les intégrations vivent sur la fiche d'agence (famille 09) | C'est une donnée d'agence | Plus de vue transverse « qui est en échec » ; contredit 7a |

**Recommandation : A** (décision 8).

---

## 10. Intelligence artificielle — `/ai`

Code : `ai/page.tsx` (33 : quatre onglets internes `Tabs`, `defaultValue="roles"`),
`components/admin/super/ai/` (1 235 lignes : `AiRolesPanel`, `AiChainDialog`, `AiUsagesPanel`,
`AiProvidersPanel`, `AiModelsPanel`, `AiDashboardPanel`, `AiEvaluationSuitePanel`) ; API `admin/ai/*`,
gestes `platform.ai.view` (lecture) et `platform.ai.manage` (réglages), tous deux `super_admin`. Tickets :
TCK-2385 (ADR-0076 § 12), TCK-2448 (ADR-0085), TCK-2449, TCK-2450, TCK-2459, TCK-2979.

**Rôle business.** Ce qui tourne sur quel modèle et ce que ça coûte : extraction des annonces du Radar,
rédaction, copilote du Fil, recherche, représentation sémantique. Une IA coupée, c'est un Radar qui ne
lit plus ; une IA sans plafond, c'est une facture en dollars.

**Fonctions existantes : à garder**

- H1 « Intelligence artificielle », sous-titre « Ce qui tourne, sur quel modèle, et ce que ça coûte
  aujourd'hui. » ; **quatre onglets** : Rôles, Usages, Fournisseurs, Coûts.
- **Rôles** : table Rôle (Extraction, Rédaction, Raisonnement, Vision, Représentation sémantique,
  Transcription des notes vocales), Chaîne (ordre de bascule « 1. anthropic · claude-haiku-5-5 »),
  Source (Configuration par défaut / Console), **Modifier** (dialogue de chaîne : maillons fournisseur,
  modèle, jetons max, monter, descendre, retirer, ajouter ; **comparaison par évaluation** du candidat à
  la référence, verdict, coût de l'évaluation, motif obligatoire pour passer outre), **Réinitialiser**
  (rôle réglé en console).
- **Usages** : table Usage (clé, libellé pour le copilote), Modèle appelé (forcé ou non), Dépensé /
  plafond du jour (dollars et ≈ F CFA), État (Actif / Coupé), **Couper / Rétablir**, **Réglages**
  (modèle forcé, plafond du jour, aide du défaut, équivalent F CFA) (`ai-super-bureau-usages.png`).
- **Fournisseurs** : table Fournisseur, État (Prêt, Clé absente, Adresse non acceptée + hôte, Absence
  d'engagement sur l'entraînement non déclarée), Modèles actifs, **Tester la connexion** (résultat :
  modèle et durée, ou motif traduit) ; **Modèles** : par fournisseur, tarifs entrée, sortie, cache
  (dollars par million de jetons), origine, état, **Corriger**, **Retirer / Rétablir**, **Revenir à la
  configuration**, **Ajouter un modèle** ; refus « modèle encore employé par … » (409)
  (`ai-super-bureau-fournisseurs.png`).
- **Coûts** : « Évaluation complète » (« Lancer l'évaluation », **confirmée**, puis rapport par usage :
  score, référence, cas, échecs, coût, verdict) ; période Du / Au ; « Aujourd'hui : $0.00 (≈ 0 F CFA)
  dépensés sur $8.33 (≈ 4 998 F CFA) » ; avis « N refus du fournisseur » ; table par jour et par usage
  (appels, coût, latence, erreurs, refus, rejets du fournisseur) ; taux d'acceptation ; références
  d'évaluation (`ai-super-bureau-couts.png`).
- Tous les gestes d'écriture passent par le second facteur.

**Ce que voit chaque niveau** : `super_admin`, tout. `viewer` et `support` (par URL seulement : aucune
entrée) : le titre, **les quatre onglets**, puis « Erreur de chargement. Votre niveau d'opérateur ne
permet pas ce geste. »

**Ce qui marche** : la page la plus outillée de la famille : chaîne de bascule réglable sans
déploiement, évaluation avant de changer de modèle, plafonds par usage avec équivalent en F CFA, motifs
d'échec traduits.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `super_admin` | **Un usage « Actif » qui ne peut pas marcher, et personne ne le dit.** Le rôle « Représentation sémantique » et l'usage `radar.embedding` (« Actif ») passent par Voyage AI, que l'onglet Fournisseurs donne « Clé absente » ; la Santé dit « Fournisseurs d'IA : OK » (la sonde ne regarde que les adresses refusées, `HealthcheckService.php:505-507`). Trois onglets et une page de santé, aucune ligne ne relie « ce rôle » à « ce fournisseur sans clé ». C'est la question « ce qui tourne » de la page. |
| P2 | `super_admin` | **Trois gestes qui touchent la plateforme partent au clic** : « Couper » un usage (`AiUsagesPanel.tsx:94` : coupe l'extraction du Radar pour tous), « Retirer » un modèle (`AiModelsPanel`), « Réinitialiser » une chaîne (`AiRolesPanel.tsx:65`). Seul le second facteur s'interpose, sans phrase d'effet. |
| P2 | `super_admin` | **Les onglets n'ont pas d'adresse** (`Tabs defaultValue="roles"`, `ai/page.tsx:19`) : un rechargement ramène aux Rôles, on ne partage pas « l'onglet Coûts ». « Coûts » porte aussi l'**évaluation complète** (un geste de qualité, bouton primaire) au-dessus des chiffres de dépense. |
| P2 | `super_admin` | **Usages en clés de code** (`socle.test_connexion`, `radar.verification_accord`, `search.variantes`) ; seuls ceux du copilote ont un libellé. Les montants s'écrivent **dollars d'abord** (« $0.00 (≈ 0 F CFA) ») ; la date se saisit en « 27-11-2026 » (champ natif). |
| P2 | `viewer`, `support` | Onglets affichés, puis refus brut (« Votre niveau d'opérateur ne permet pas ce geste. ») : la règle d'ADR-0142 § 2. |
| P3 | libellés | « tokens », « Rôles » (homonyme des rôles d'agence), « Source : Configuration par défaut », « Représentation sémantique ». |

**Proposition — bureau** *(entrée « Intelligence artificielle » de Plateforme)*

- **Un bandeau du jour** au-dessus des onglets : « Aujourd'hui : 1 240 F CFA dépensés sur 4 998 F CFA ·
  ⚠ 1 usage actif sur un fournisseur sans clé (Représentation sémantique → Voyage AI) · 0 usage coupé ».
- **Onglets adressables** (`?onglet=usages`), dans la même `SousNavigation` que le reste de la console
  (un onglet = une adresse) ; l'évaluation complète passe dans **Rôles** (elle sert à changer de modèle).
- **Usages en français** (« Extraction des annonces du Radar », clé en petit), regroupés par domaine
  (Radar, Copilote du Fil, Recherche, Socle) ; montants **F CFA d'abord**, dollars en infobulle.
- **« Couper »** ouvre une confirmation qui dit l'effet (« Le Radar n'extraira plus les annonces
  saisies. Les saisies restent en attente. »).

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Bandeau du jour + quatre onglets adressables** *(recommandée)* | Bandeau (dépense, incohérences, coupures) ; onglets Rôles (avec évaluation), Usages (en français, par domaine), Fournisseurs et modèles, Coûts ; confirmations | Garde tout l'existant ; la question « ce qui tourne » a sa réponse en tête | Le contrôle « usage sur fournisseur sans clé » est à calculer (front, à partir de rôles + fournisseurs, ou API) |
| **B — Vue d'ensemble par usage** | Une seule table : usage → chaîne → fournisseur (état) → dépense du jour → état ; détails en panneau | Tout le chemin d'un usage sur une ligne | Refond quatre écrans ; la gestion des modèles et tarifs reste à placer |

**Recommandation : A.**

---

## 11. Journal d'audit — `/audit`

Code : `audit/page.tsx` (23, serveur), `components/admin/super/CrossTenantAuditTable.tsx` (244) ;
`lib/audit-events.ts` ; API `CrossTenantAuditController` (`admin.php:200-208`, aucun geste). Tickets :
TCK-600 (impersonation), TCK-601 (préréglage, export), TCK-613, TCK-2336.

**Rôle business.** La preuve : « qui a suspendu cette agence ? », « qui a vu les données de ce
locataire ? », « qui a changé le plafond de révision ? ». Pour un litige, une demande de la CDP
(données personnelles), un associé qui doute. Un journal qu'on ne sait pas lire n'est pas une preuve.

**Fonctions existantes : à garder**

- `<title>` « Audit cross-tenant — Console Takussan », H1 « Audit cross-tenant », sous-titre « Toutes
  les actions sensibles enregistrées par le journal d'activité plateforme. »
- **Préréglage** « Tout le journal » / « Gestes sensibles » (avec phrase d'aide) ; **« Exporter (CSV) »**
  des filtres affichés, par lien signé que seul le demandeur télécharge (TCK-601/613), second facteur,
  message « N lignes exportées ».
- Filtres : Événement (saisie différée), ID de l'auteur, Date depuis, Date jusqu'à ; « 11 612
  résultats » ; Réinitialiser.
- Table de 25 par page : Date, **Événement traduit** (TCK-2336 ; description brute pour un événement sans
  clé), Auteur (« User #3 »), Sujet (« Lease #84 ») ; pagination ; états chargement, vide, erreur.
- Reçu de l'API et **non affiché** : `properties` (le détail du changement) et `impersonator`
  (l'opérateur derrière une action faite en impersonation, ADR-0055) (`types/super-admin.ts:374-387`).

**Ce que voit chaque niveau** : `super_admin`, tout. `viewer` et `support` (par URL) : préréglage,
« Exporter (CSV) », filtres, puis « Accès réservé aux super-administrateurs. » en rouge
(`audit-viewer-bureau.png`).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `super_admin` | **Le journal ne se lit pas.** « Modification · User #3 · Lease #84 » (`CrossTenantAuditTable.tsx:105-114`, `causer_type.split('\\').pop()`) : ni le nom de l'auteur, ni l'objet nommé, ni **ce qui a changé** (`properties`, reçu, jamais affiché), ni **l'opérateur derrière une impersonation** (`impersonator`, reçu, jamais affiché), ni lien vers l'objet. On ne peut répondre à aucune des questions de la page. Le même défaut est relevé sur l'accueil (famille 08, § 2). |
| P2 | `super_admin` | **Des filtres pour développeur** : l'événement se tape en clé (« ex. super_admin_agen… »), l'auteur en identifiant numérique ; pas de filtre par objet (« tout ce qui touche Dakar Immo »), ni par famille d'événement (comptes, argent, réglages). |
| P2 | `viewer`, `support` | Préréglage, export et filtres rendus, puis refus en rouge : un bouton d'export à qui ne peut pas exporter. |
| P3 | libellés | « Audit cross-tenant », « ID de l'auteur », « Sujet ». |

**Téléphone** : lisible pour les trois premières colonnes, le sujet hors champ (`audit-super-tel.png`).

**Proposition — bureau** *(entrée « Journal d'audit » de Plateforme)*

```
[Tout le journal] [Gestes sensibles]   Famille [Toutes ▾] Auteur [Tous ▾] Objet [Agence, bien, personne…] Période [7 j ▾]  [Exporter…]
13:40  Pape Ndiaye a débloqué le compte d'Awa Ndiaye                         Comptes   ›
13:02  Mariama Diallo a modifié « Frais de retard » : 5 % → 3 %              Réglages  ›
11:15  Ibrahima Fall (en consultant le compte de Fatou Sow) a ouvert le bail…  Impersonation ›
        panneau : qui, quand, d'où (adresse IP si gardée), objet (lien), avant → après
```

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Des phrases, un panneau de détail** *(recommandée)* | Une ligne = « Auteur a verbe objet » avec famille et heure ; filtres par famille, auteur (nom), objet ; panneau avant → après, impersonation, lien | Répond à « qui a fait quoi » sans export | Ticket API : noms de l'auteur et de l'objet dans la réponse (aujourd'hui type + id) |
| **B — Table enrichie** | Colonnes Auteur (nom), Objet (nom), Changement (résumé), Impersonation | Moins de travail | Le détail d'un changement ne tient pas dans une cellule |

**Recommandation : A** (décision 9).

---

## 12. Vitesse du site — `/web-vitals`, et où elle doit vivre

Code : `web-vitals/page.tsx` (26, serveur), `components/admin/super/SignauxWebDesVisiteurs.tsx` (159),
`lib/queries/super-admin-web-vitals.ts` ; API `AdminWebVitalController` (`admin.php:300`, geste
`platform.reports.view`) ; entrée « Vitesse du site » sous « Vue d'ensemble », à côté de « Reporting »
(`SuperAdminSidebar.tsx:110`). Tickets : TCK-3025 (ADR-0141 § 6).

**Rôle business.** Ce que vivent les **vrais** visiteurs du site public, page par page : une page de
lieu à 5,5 s au téléphone, c'est un visiteur de Pikine sur 3G qui repart avant de voir un bien, et un
classement Google qui baisse. C'est une lecture **de marché et de croissance** (SEO, conversion), sur 7
ou 28 jours ; pas une lecture d'incident.

**Fonctions existantes : à garder**

- `<title>` et H1 « Vitesse du site public », sous-titre « Ce que vivent les vrais visiteurs, page par
  page : le 75ᵉ centile des Core Web Vitals. » ; phrase d'explication (« Trois visiteurs sur quatre ont
  vécu mieux que la valeur affichée. Seuils de Google : LCP bon jusqu'à 2,5 s, INP jusqu'à 200 ms, CLS
  jusqu'à 0,10. ») ; bascule **7 jours / 28 jours** (28 par défaut).
- Table : une ligne par **gabarit** dans l'ordre du parcours (Accueil, Liste des biens, Fiche d'un bien,
  Page de lieu, Guide, Indice des prix, Autres pages ; un gabarit inconnu suit sous sa valeur brute),
  six colonnes **LCP / INP / CLS × Téléphone / Bureau** ; chaque case : valeur (« 5,5 s », « 990 ms »,
  « 0,03 »), note (Bon, À améliorer, Mauvais), nombre de mesures ; « — » sans mesure
  (`web-vitals-super-bureau.png`).
- États : squelette ; vide « Pas encore de mesures… » ; erreur.

**Ce que voit chaque niveau** : les trois niveaux, la page entière (geste `platform.reports.view`).

**Ce qui marche** : une table dense et juste (le ticket l'a voulue ainsi), l'explication du 75ᵉ centile
en une phrase, l'ordre du parcours.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | tous | **Un « Mauvais » sur 2 mesures pèse autant qu'un verdict sur 2 000.** « Guide · LCP téléphone 4,9 s Mauvais · 2 mesures » s'affiche avec la même pastille rouge qu'un résultat solide ; aucun seuil d'échantillon (« indicatif sous 50 mesures »), aucun verdict en tête (« 2 gabarits lents au téléphone : Page de lieu, Guide »). |
| P2 | tous | **Une lecture en échec rendue comme un état vide** : le titre d'erreur s'affiche dans l'`EmptyState` de la table, sans « Réessayer » (`SignauxWebDesVisiteurs.tsx:147-152`). |
| P2 | navigation | **Rangée sous « Vue d'ensemble », à côté de « Reporting », comme une page à part.** ADR-0142 § 4 la range dans **Rapports** ; l'audit de la famille 10 (§ « Décisions », note sur 5a) proposait la famille 13, à côté de la santé. À trancher (décision 1). |
| P2 | téléphone | La table de sept colonnes défile de côté ; seules « LCP · Téléphone » et le début de « LCP · Bureau » sont visibles (`web-vitals-super-tel.png`). Lisible suffit, mais la question du téléphone (« et au téléphone ? ») est celle qui se lit le moins. |
| P3 | libellés | Sigles LCP, INP, CLS sans phrase (« Affichage du contenu principal », « Réactivité », « Stabilité de la mise en page ») ; « gabarit », « Core Web Vitals », « 75ᵉ centile » ; `<title>` sans « — Console Takussan ». |

**Où elle doit vivre.** **Dans Rapports (famille Accueil), en second onglet `SousNavigation` :
« Activité » (`/reports`) · « Vitesse du site » (`/web-vitals`).** C'est déjà écrit (ADR-0142 § 4) et
câblé dans le ticket de la brique (TCK-3037 : `SousNavigation` branchée sur `/reports` et `/web-vitals`).
Ce qui départage : (1) **le geste** est `platform.reports.view`, celui des rapports ; la santé est
`platform.health.view` : la ranger en Santé mêlerait deux gestes dans une même entrée ; (2) **l'horizon**
est de 7 à 28 jours, une tendance ; la santé est une lecture de la minute ; un point d'état de santé ne
peut pas s'allumer sur un 75ᵉ centile ; (3) **le lecteur** est le `viewer` (associé, investisseur), qui
lit Rapports. Ranger la page en famille 13 demanderait d'amender ADR-0142 § 4 **et** TCK-3037.

**Proposition — bureau** *(Rapports › onglet « Vitesse du site »)*

```
┌─ Rapports ──────────────────────────────────────────────────────────────────────────────────┐
│ [Activité] [Vitesse du site]                                                                  │
├────────────────────────────────────────────────────────────────────────────────────────────┤
│ Au téléphone, 2 types de pages sont lents : Page de lieu (5,5 s), Guide (4,9 s, indicatif)    │
│ Au bureau, tout est bon.                                         [7 jours] [28 jours]         │
│ TYPE DE PAGE       AFFICHAGE (LCP)        RÉACTIVITÉ (INP)       STABILITÉ (CLS)              │
│                    Téléphone  Bureau      Téléphone  Bureau      Téléphone  Bureau            │
│ Page de lieu       5,5 s ✗    2,2 s ✓     —          —           0,00 ✓     0,00 ✓            │
│ Guide              4,9 s ✗ⁱ   2,2 s ✓     24 ms ✓    72 ms ✓     …                            │
└────────────────────────────────────────────────────────────────────────────────────────────┘
  ⁱ indicatif : moins de 50 mesures ; nombre de mesures en infobulle ; Téléphone avant Bureau
```

**Approches de maquette** *(bureau 1440 ; téléphone 390 lisible)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Un verdict, puis la table** *(recommandée)* | Phrase en tête (types de pages lents, par appareil) ; en-têtes groupés par mesure, téléphone d'abord ; cases indicatives sous un seuil ; dans Rapports | Le `viewer` a sa réponse sans lire 42 cases | Le seuil « indicatif » est à fixer (50 mesures proposé) |
| **B — Table actuelle, rangée** | Même table, dans Rapports, sigles expliqués en infobulle, erreur ≠ vide | Petit | Pas de verdict ; les échantillons minces restent alarmants |

**Recommandation : A** (décision 1 pour la place).

---

## Navigation de la famille — bureau et téléphone

**Aujourd'hui** : groupe « Plateforme » de la colonne : Paramètres, Intégrations, IA, Feature flags,
Alertes, Audit, Demandes de droits, Système (› Santé, Jobs échoués, Maintenance, Planificateur), soit
**12 entrées**, sous le pli ; « Vitesse du site » sous « Vue d'ensemble ». Le `viewer` et le `support`
voient « Système » (qui ouvre l'index aux trois liens refusés), « Santé » et « Planificateur ».

**Coque retenue (c)**, colonne de la famille **Plateforme** (ids de `FAMILLES_CONSOLE`) :

| Entrée | Onglets (`SousNavigation`) | `viewer` | `support` | `super_admin` |
|---|---|---|---|---|
| **Santé** ● | État · Tâches en échec ③ · Planificateur ● | État, Planificateur | État, Planificateur | les trois |
| **Maintenance** | — | — | — | oui |
| **Paramètres** | Plateforme · Fonctions activables · Intégrations ⚠ | — | — | les trois |
| **Intelligence artificielle** | Rôles · Usages · Fournisseurs · Coûts (adressables) | — | — | oui |
| **Journal d'audit** | — | — | — | oui |

Et dans **Accueil › Rapports** : Activité · **Vitesse du site** (trois niveaux).

**Ce que montrent les marques de la colonne** : le **point** de Santé suit le verdict de l'onglet État ;
le **compteur** de « Tâches en échec » est le nombre de tâches en échec (`super_admin` seul) ; le point
du Planificateur, une tâche en retard ou en échec ; un **⚠** sur l'onglet Intégrations quand une
intégration est en échec (le bandeau actuel). Le `viewer` et le `support` ne voient que Santé dans la
famille : la famille reste dans leur rail, avec une seule entrée.

**Parcours relevés et leur coût**

| Tâche | Aujourd'hui | Proposé |
|---|---|---|
| Super-admin, téléphone, alerte « santé dégradée » : quoi ? | Menu → défiler → Système › Santé → lire 15 tuiles, explication coupée : 3 gestes + lecture | Onglet « Santé » → verdict en phrase : 1 geste |
| Super-admin, téléphone : rejouer une tâche en échec | Menu → Système › Jobs échoués → table à faire défiler de côté → « Rejouer » sans confirmation | Santé → Tâches en échec → la tâche → « Rejouer cette tâche » confirmé : 3 gestes |
| `viewer` : la machine tourne-t-elle ? | Système → index → « Scheduler » → 72 noms de classes, statut hors écran au téléphone | Santé → Planificateur → « 72 tâches · 70 à l'heure · 1 en retard » |
| `viewer` clique « Échecs 24 h » | Page fermée, « 0 » faux | Pas de lien ; un chiffre seulement |
| Super-admin : « l'Orange Money de Dakar Immo ne passe plus » | 8 cartes indiscernables, « Webhooks » s'ouvre hors écran | Paramètres › Intégrations → filtre Dakar Immo → panneau : test, notifications |
| Super-admin : qui a modifié les frais de retard ? | Audit → taper une clé d'événement → « User #3 » | Journal → Famille « Réglages » → « Mariama Diallo a modifié « Frais de retard » : 5 % → 3 % » |
| Super-admin : fermer la plateforme pour un déploiement | Formulaire → « Programmer » (un clic, sans récapitulatif) | « Programmer une maintenance » → trois temps → récapitulatif → second facteur |

**Téléphone** : **Santé est conçue** (§ 5) ; les autres pages restent **lisibles** : Maintenance (et
« Annuler » si 5a), Paramètres en lecture (aucun réglage au téléphone), IA en lecture, Journal en
phrases (une ligne de 64 px par entrée).

---

## Transversal

- **Le geste avant le lien, ici.** Les pièges de la famille sont tous des **liens vers un refus** :
  l'index `/system` (3 cartes), la tuile « Échecs 24 h ». Et un **refus déguisé en donnée** : « Jobs en
  échec 0 ». La règle d'ADR-0142 § 2 s'applique telle quelle ; la garde de page de TCK-3037 couvre les
  pages, mais **la tuile et le compteur** sont des composants à passer par `<Geste>`.
- **Les gestes qui touchent toute la plateforme partent au clic.** Programmer ou annuler une
  maintenance, couper un usage d'IA, retirer un modèle, réinitialiser une chaîne, rejouer une tâche,
  basculer un drapeau pour tout le monde. Le second facteur protège **qui** agit, pas **ce qu'il fait** :
  il faut un récapitulatif qui dit l'effet en une phrase (décision 6). Les deux bons exemples existent
  déjà dans la famille : la phrase « REJOUER » et la confirmation de l'évaluation complète.
- **Une lecture en échec n'est jamais un vide.** Planificateur (« aucune tâche ») et Vitesse du site
  (titre d'erreur dans l'état vide) confondent les deux : `PageDeConsole` / `DataState` (TCK-3037)
  doivent être la seule porte.
- **Des données reçues et jetées.** Agence d'une intégration, environnement, dernière utilisation ;
  détail par file de la santé ; avant/après et impersonation du journal ; historique du planificateur.
  Beaucoup de constats de cette famille se corrigent **sans API**, en affichant ce qui arrive déjà.
- **La console parle code.** Noms de classes PHP, commandes artisan, clés de drapeaux, clés d'usages
  d'IA, « User #3 », JSON brut. Règle proposée : **un nom en français pour tout ce qui s'affiche**, la
  clé technique en petit, en dessous, pour le `super_admin`.
- **Anglicismes** de la famille : Healthcheck, Scheduler, jobs, queue, workers, payload, run, feature
  flags, rollout, override, providers, webhooks, cross-tenant, tokens.
- **`<title>`** : sept pages clientes de la famille n'ont pas de `generateMetadata` (« Takussan —
  Immobilier au Sénégal »).

---

## Synthèse

**Chantiers classés**

| # | Chantier | Pages | Sév. max | Effort | Pourquoi d'abord |
|---|---|---|---|---|---|
| A | **Santé à trois onglets** : verdict en phrase, ce qui ne va pas d'abord, files par file, téléphone conçu ; tâches en échec groupées et sûres à rejouer ; planificateur qui voit le retard | `system/*` | P1 | L | Le geste urgent de la famille ; 5 P1 |
| B | **Gestes à récapitulatif** : maintenance (dialogue guidé, second facteur), coupures d'IA, rejeu d'une tâche, bascule d'un drapeau, réglages (avant → après) | maintenance, ai, jobs, flags, settings | P1 | M | Le geste le plus lourd de la console part au clic |
| C | **Intégrations par agence** : table, panneau identifiants + test + notifications | `integrations` | P1 | M | On remplace les identifiants de paiement d'une agence sans savoir laquelle |
| D | **Journal d'audit en phrases** : noms, objet, avant → après, impersonation, filtres par famille et par nom | `audit` | P1 | M | La preuve ne se lit pas ; même défaut sur l'accueil (08) |
| E | **IA : ce qui tourne vraiment** : bandeau du jour, cohérence usage ↔ fournisseur, onglets adressables, libellés | `ai` | P1 | M | Un usage actif sur un fournisseur sans clé passe inaperçu |
| F | **Paramètres et fonctions activables** : sommaire, une barre, avant → après ; drapeaux en phrases, portée en clair, « Pour vous » | `settings`, `feature-flags` | P2 | M | Règles de toute la plateforme |
| G | **Vitesse du site dans Rapports** : verdict, échantillons indicatifs, libellés | `web-vitals` | P2 | S | Petit ; la place est décidée par ADR-0142 |

**Comptes** : 12 fiches (11 pages et la page Santé à trois onglets) ; comptes pris sur les lignes des
tableaux de constats. **P0 = 0 · P1 = 9 · P2 = 35 · P3 = 11.**
Détail : index 1 P1 · 1 P3 ; État 2 P1 · 4 P2 · 1 P3 ; Tâches en échec 1 P1 · 3 P2 · 1 P3 ;
Planificateur 1 P1 · 3 P2 · 1 P3 ; Maintenance 1 P1 · 3 P2 · 1 P3 ; Paramètres 4 P2 · 1 P3 ; Fonctions
activables 4 P2 · 1 P3 ; Intégrations 1 P1 · 4 P2 · 1 P3 ; IA 1 P1 · 4 P2 · 1 P3 ; Journal 1 P1 · 2 P2 ·
1 P3 ; Vitesse du site 4 P2 · 1 P3.

**Correctifs qui n'attendent pas de maquette** (sans choix de design) :

- retirer le lien de la tuile « Échecs 24 h » pour qui n'a pas le geste, et ne pas rendre le chiffre
  « Jobs en échec » avant la lecture (A) ;
- rendre l'erreur du planificateur et de la vitesse du site comme une erreur, avec « Réessayer » (A, G) ;
- confirmer « Rejouer » (une tâche), « Couper » (usage d'IA), « Annuler la fenêtre » (B) ;
- afficher l'agence, l'environnement et la dernière utilisation sur chaque intégration ; ouvrir le
  journal des notifications **dans la vue** (C) ;
- nommer l'auteur et l'objet du journal d'audit (même correctif que l'accueil, famille 08) (D) ;
- corriger le libellé « Vous testez » (n'afficher l'essai que pour une bascule de session réelle) (F) ;
- donner un `<title>` aux sept pages clientes ; aligner H1 et colonne (« Santé », « Planificateur »,
  « Tâches en échec ») ; sous-titres de Paramètres et d'Intégrations conformes à leur contenu ;
- ne montrer le message d'exception brut d'une sonde qu'au `super_admin` (A).

## Décisions qui reviennent au porteur

1. **Où vit la Vitesse du site.**
   a) **Dans Rapports (famille Accueil)**, second onglet `SousNavigation` : « Activité » · « Vitesse du
   site » ; comme ADR-0142 § 4 et TCK-3037.
   b) Dans Santé, en quatrième onglet.
   c) Une entrée à part dans Plateforme.
   **Recommandation : a.** Même geste que les rapports (`platform.reports.view`), même lecteur (le
   `viewer`), même horizon (7 à 28 jours). b mêle deux gestes et une tendance à une lecture de la minute ;
   b et c demandent d'amender ADR-0142 § 4 **et** TCK-3037.

2. **L'onglet État de la santé.**
   a) **« Ce qui ne va pas d'abord »** : verdict en phrase, services en faute dépliés (motif, depuis,
   lien), files par file, services sains repliés par domaine, une heure, « Relancer les sondes » ; le
   `viewer` lit le nombre de tâches en échec sans lien.
   b) Tuiles groupées par domaine, la tuile en faute pleine largeur.
   c) Table dense des services.
   **Recommandation : a.** C'est la seule qui répond en une lecture au téléphone. Ticket API : date de
   passage à l'état courant (« depuis »), route de relance des sondes.

3. **Les tâches en échec.**
   a) **Groupées par type**, nom lisible, première ligne d'exception, mention « sûre / non sûre à
   rejouer », panneau de détail, « Rejouer » toujours confirmé.
   b) Liste à plat lisible, panneau de détail.
   c) Correctif minimal (nom de la tâche, confirmation).
   **Recommandation : a.** Une rafale est une ligne ; le risque du rejeu est dit avant le geste. Ticket
   API léger : catalogue des tâches (nom, domaine, sûreté du rejeu).

4. **Le planificateur.**
   a) **« À l'heure, en retard, en échec »** : cadence, prochaine exécution, état « En retard », 7
   derniers passages, noms en français par domaine (ticket API).
   b) Groupé par domaine, sans « prochaine ».
   c) Correctif minimal sans API (statut visible, échecs d'abord, filtre).
   **Recommandation : a, et c tout de suite.** Sans cadence attendue, la page ne verra jamais une tâche
   arrêtée, la seule panne qu'on vient y chercher.

5. **La maintenance au téléphone.**
   a) **Lisible, avec « Annuler la maintenance » confirmé** ; programmer reste au bureau.
   b) Tout au téléphone (programmer compris).
   c) Lecture seule au téléphone.
   **Recommandation : a.** Annuler une fermeture déclenchée par erreur est un geste urgent ; en
   programmer une ne l'est pas.

6. **Les gestes qui touchent toute la plateforme.**
   a) **Un récapitulatif qui dit l'effet**, puis le second facteur : programmer ou annuler une
   maintenance, couper un usage d'IA, retirer un modèle, réinitialiser une chaîne, rejouer une tâche,
   basculer un drapeau pour tout le monde, enregistrer des réglages (avant → après). La phrase à retaper
   reste réservée aux gestes de masse irréversibles (tout rejouer, supprimer).
   b) Le second facteur seul, comme aujourd'hui.
   c) Une phrase à retaper partout.
   **Recommandation : a.** Le second facteur dit qui agit, pas ce qui va se passer ; c rend la phrase
   machinale.

7. **Les réglages de la plateforme.**
   a) **Sommaire, une seule barre d'enregistrement, récapitulatif avant → après.**
   b) Un enregistrement par section, avec récapitulatif.
   c) Une catégorie par sous-onglet.
   **Recommandation : a.** L'API reçoit déjà le brouillon entier ; c ajoute un troisième niveau
   d'onglets.

8. **Les intégrations.**
   a) **Table par agence et panneau latéral** (identifiants, test, notifications reçues), lien depuis la
   fiche d'agence, et une ligne de lecture « Fournisseurs de la plateforme » renvoyant à Santé.
   b) Cartes groupées par agence.
   c) Les intégrations quittent Paramètres pour la fiche d'agence (famille 09).
   **Recommandation : a.** On garde la vue transverse « qui est en échec », et on trouve l'agence en
   un filtre. c contredit 7a.

9. **Le journal d'audit.**
   a) **Des phrases et un panneau de détail** (avant → après, impersonation, lien), filtres par famille,
   par nom et par objet ; ticket API : noms de l'auteur et de l'objet.
   b) Table enrichie de colonnes.
   **Recommandation : a.** Le même composant de phrase sert l'accueil (« Dernières actions de
   l'équipe », famille 08) : un seul ticket pour les deux.

10. **Les fonctions activables.**
    a) **Une phrase par fonction**, portée en clair (« 30 % des agents de Dakar Immo »), essai personnel
    séparé (« Pour vous »), rôles en cases et agences en jetons, résumé avant d'enregistrer.
    b) Cartes par fonction avec interrupteur.
    **Recommandation : a.** b invite à basculer d'un clic ce qui touche toutes les agences.

## Retenu (délégué, 2026-12-03)

Le porteur a délégué le choix (« valide tes propres recommandations après mûre réflexion, sois
ambitieux », 2026-12-03). Retenu : **1a · 2a · 3a · 4a (et c tout de suite) · 5a · 6a · 7a · 8a · 9a ·
10a**, maquettes des approches recommandées.

- **1a** confirme ADR-0142 § 4 : la vitesse du site est un onglet de Rapports.
- **6a** est la règle de toute la console pour un geste qui touche toute la plateforme : récapitulatif
  de l'effet, puis second facteur ; la phrase à retaper reste aux gestes de masse irréversibles.
- **9a** : le composant « phrase d'une action » est commun au journal d'audit et aux « Dernières actions
  de l'équipe » de l'accueil (TCK-3038) ; un seul contrat d'API pour les noms de l'auteur et de l'objet.
