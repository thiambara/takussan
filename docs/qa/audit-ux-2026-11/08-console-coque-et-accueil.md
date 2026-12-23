# Famille 8 — Console `/super-admin` : coque, accueil, alertes, et architecture de la console

> Audit du 2026-11-23 sur `dev` (445e767c9). Méthode, sévérités et limites : [README](README.md).
> Bureau 1440 × 900, téléphone 390 × 844 tactile, Chrome jetable connecté par l'écran de connexion
> réel (e-mail, mot de passe, code TOTP), `next dev`.
> Opérateurs : `super@takussan.sn` (`super_admin`), `viewer@audit.takussan.sn` (`viewer`),
> `support@audit.takussan.sn` (`support`). Les deux derniers ont été créés localement pour l'audit.
> Captures : `scratchpad/audit-console/captures/f08/` (non versionnées).

> **Numérotation** : la famille 7 de la visionneuse est « Le Fil » (messagerie). La console prend les
> numéros **8 à 13** : 08 coque, accueil et alertes · 09 comptes et agences · 10 argent ·
> 11 contenu et confiance · 12 Radar · 13 plateforme.

> **Décisions de cadrage du porteur (2026-11-23)**, que cet audit applique :
>
> 1. la famille 08 passe en premier ;
> 2. le **bureau d'abord** : au téléphone, seuls les gestes urgents sont conçus (alertes, KYC,
>    modération, santé du système), le reste doit seulement rester lisible ;
> 3. l'identité visuelle se tranche sur maquettes, avec au moins une approche dans la charte Lin
>    et une console plus dense et plus sobre (**⚑ écart de charte**) ;
> 4. refonte de fond : architecture de toute la console (49 pages), fusions et scissions, rôle de
>    l'accueil ;
> 5. la fidélité au pixel ensuite ([ADR-0106](../../adr/0106-la-maquette-retenue-fait-foi-au-pixel.md),
>    [ADR-0107](../../adr/0107-la-densite-du-bureau-est-un-jeu-de-jetons.md)).

**Qui vient ici, et pour quoi.** La console est l'outil de l'équipe Takussan. Elle a trois niveaux
d'opérateur ([ADR-0047](../../adr/0047-niveaux-d-operateur-plateforme.md),
`PlatformAbility::forLevel()`) :

- **`super_admin`**, le porteur et un ou deux associés. Ils viennent plusieurs fois par jour, au
  bureau, pour **décider** : valider un KYC, trancher en modération, approuver un passage en agence,
  approuver des reversements, rejouer un job, régler la plateforme. Ils ouvrent aussi la console au
  téléphone, le soir ou en déplacement, quand une alerte tombe (« la file des paiements a échoué »,
  « un KYC attend depuis 3 jours »).
- **`support`**, un chargé de support. Il passe ses journées dans la console : il cherche une
  personne (« le locataire dit qu'il ne reçoit pas son code »), débloque, réinitialise la double
  authentification, ferme les sessions, bloque un compte, **lit** la file de modération sans pouvoir
  y décider, et fait tourner le Radar (démarchage d'annonceurs). Son outil premier est la
  **recherche**.
- **`viewer`**, un associé, un investisseur ou un comptable. Il passe une fois par semaine, sans
  rien toucher : rapports, agences, santé, planificateur.

**La mesure de succès de la coque et de l'accueil** : en moins de cinq secondes, l'opérateur sait
(1) si la plateforme va bien, (2) ce qui attend **son** geste, du plus urgent au moins urgent, et (3)
où se trouve n'importe laquelle des 49 pages, **sans jamais tomber sur un refus**. Chaque fiche se
juge à ça.

**Limites de l'environnement relevées**

- **Machine très chargée par un autre projet** (`load average` de 73 à 185 sur 8 cœurs pendant
  l'audit). Plusieurs attentes de l'outil ont dépassé 120 s avant que la page soit prête, et les pastilles de la colonne arrivent
  plusieurs secondes après la page hors de l'accueil. **Aucune lenteur n'est comptée comme un
  défaut.**
- **Langue des erreurs.** Les contextes `viewer` et `support` ont été ouverts dans un navigateur
  jetable réglé en anglais. Le cookie `NEXT_LOCALE=fr` a été posé à la main, mais l'API traduit ses
  messages selon `Accept-Language` (relevé : `accept-language: en-US`, réponse
  `{"code":"auth.super_admin_required","message":"Access reserved for super administrators."}`).
  Les captures montrent donc des refus **en anglais**. Le défaut de fond (des refus sur l'accueil) ne
  dépend pas de la langue. Que le message suive le navigateur et non l'interface est relevé en P3
  (§ 4), sans plus.
- **Double authentification.** La connexion avec code TOTP a été relevée pour les trois niveaux. La
  demande de preuve à l'entrée de la console (`EntreeConsoleDoubleFacteur`, code
  `two_factor_step_up_required`) ne s'est pas présentée : le code venait d'être saisi. Elle est
  décrite **à la lecture du code**.
- **Impersonation** : décrite **à la lecture du code**. Aucune session n'a été ouverte, parce qu'une
  session prévient la personne visée par notification (`impersonation.ended`).
- **Alertes** : la base n'avait aucune règle. Une règle a été créée pour relever la table, puis
  supprimée (suppression confirmée par « SUPPRIMER »). La base est revenue à son état initial.
- **Données de démo** (signalées ici une seule fois, jamais comptées) : 2 023 signalements de
  modération, 4 agences seulement, une activité récente datée de 2027, un super-admin nommé
  « Takussan SuperAdmin ». « User #3 » ne vient pas des données : c'est le code (§ 2).
- **Outils de `next dev`** (le rond « N », TanStack Query) : ils couvrent le pied de la colonne et
  ne sont pas comptés.

## Pages

1. [La coque de la console](#1-la-coque-de-la-console) : barre du haut, colonne, tiroir du
   téléphone, recherche globale, menu du compte, passage vers `/app`, impersonation vue de la coque
2. [Accueil : `/super-admin`](#2-accueil--super-admin)
3. [Alertes : `/super-admin/alerts`](#3-alertes--super-adminalerts)
4. [Entrée : garde, double facteur, première activation](#4-entrée--garde-double-facteur-première-activation)

Puis : [Architecture de la console](#architecture-de-la-console) (inventaire des 49 pages,
proposition de familles 09 à 13), [Navigation de la famille](#navigation-de-la-famille--bureau-et-téléphone),
[Transversal](#transversal), [Synthèse](#synthèse) et
[Décisions qui reviennent au porteur](#décisions-qui-reviennent-au-porteur).

---

## 1. La coque de la console

Code : `takussan-web/src/app/(super-admin)/super-admin/layout.tsx` (garde),
`components/layout/SuperAdminShell.tsx` (108 lignes), `SuperAdminTopbar.tsx` (90),
`SuperAdminSidebar.tsx` (454 : `NAV_GROUPS`, `navigationPour`, `useNavBadge`), `UserMenu.tsx`,
`components/admin/super/GlobalSearch.tsx`, `PlatformAbilitiesProvider.tsx`,
`lib/platform-abilities.ts`, `lib/navigation/active-path.ts`. Décisions et tickets : TCK-145,
TCK-358 (liseré), TCK-359 (focus, lien d'évitement), TCK-503 (`h-dvh`), TCK-572 (bandeaux),
TCK-600/ADR-0047 (gestes), TCK-621 (marque), ADR-0055 (impersonation).

**Rôle business.** La coque est le cadre de toute la journée du support et de chaque décision du
super-admin. Elle décide combien de gestes coûte une file, si l'opérateur sait **quel niveau** il a
et **dans quel espace** il est (console ou `/app`), et si une page lui est vraiment ouverte. Une
console qui fait chercher coûte des heures de support. Une console qui laisse croire qu'on peut agir
alors qu'on ne peut pas fait perdre la confiance de l'opérateur dans son outil.

**Fonctions existantes : à garder** (relevées au navigateur et dans le code)

- *Signal de l'espace* : un **liseré `--primary` de 4 px** en haut de la fenêtre, permanent
  (`SuperAdminShell.tsx:73`, TCK-358 : le gris de fond ne contrastait qu'à 1,04:1) ; la barre du
  haut et la colonne sont **sombres** (`dark`), le contenu est sur `--muted`.
- *Lien d'évitement* « Aller au contenu principal », premier élément focalisable (TCK-359), vers
  `<main id="super-admin-main" tabIndex={-1}>`.
- *Barre du haut, 56 px* (`SuperAdminTopbar.tsx`) : au téléphone, bouton « Ouvrir le menu » ;
  marque « TAKUSSAN » et pastille « CONSOLE », lien vers `/super-admin` nommé « Takussan · Console » ;
  à droite **« Rechercher » `Ctrl K`** (geste `platform.search.global`), choix de langue compact
  (FR / EN / WO), menu du compte (avatar et prénom dès `lg`).
- *Colonne de 256 px* (`w-64`, `SuperAdminSidebar.tsx:290`) : surtitre « CONSOLE TAKUSSAN »,
  « Espace plateforme » ; **5 groupes** titrés en capitales (Vue d'ensemble, Opérations, Revenus,
  Contenu, Plateforme) ; **33 entrées** pour un `super_admin` ; enfants indentés avec filet
  (Tags › Équipements proposés ; Système › Santé, Jobs échoués, Maintenance, Planificateur) ;
  l'entrée active est pleine (`bg-sidebar-primary`), le parent reste allumé sous son enfant ;
  **pastilles de file** sur « Demandes d'upgrade » (1) et « Modération » (« 99+ » pour 2 023),
  rafraîchies toutes les 60 s et invalidées par les écrans de décision (`useNavBadge`, TCK-268/360) ;
  anneaux de focus mesurés (5,31:1 et 4,83:1) ; défilement propre de la colonne
  (`overscroll-contain`, gouttière stable).
- *Filtrage par geste* : `navigationPour(can)` retire les entrées que le niveau ne détient pas ; une
  entrée **sans geste déclaré** est réservée au `super_admin` (`PlatformAbilitiesProvider` :
  `geste === undefined ? level === 'super_admin'`). Relevé : `viewer` voit **6 entrées** (Console,
  Reporting, Agences, Système, Santé, Planificateur), `support` en voit **9** (plus Utilisateurs,
  Modération, Radar), `super_admin` **33**.
- *Pied de la colonne* : « Retour à l'espace perso » → `/app`.
- *Tiroir du téléphone* : la même colonne, en feuille gauche, avec le logo en tête (TCK-621) ; se
  ferme à la navigation.
- *Recherche globale* (`GlobalSearch.tsx`) : dialogue « Recherche globale », « E-mail, téléphone,
  référence, transaction, NINEA ou nom » ; dès 3 caractères, résultats **groupés par type**
  (Utilisateurs, Agences, Biens, Réservations, Baux, Factures, Paiements, Reversements), avec une
  sous-ligne et l'agence à droite ; navigation au clavier (flèches, Entrée) avec
  `aria-activedescendant` ; états « Au moins 3 caractères », « Aucun résultat pour « … » », erreur.
  Relevé pour « dakar » : 5 personnes, 1 agence, 5 biens (`recherche-super-bureau.png`).
- *Menu du compte* (`UserMenu.tsx`) : nom complet ; « Mon profil » ; « Administration » (quand
  le compte a un accès d'administration d'agence, `entreeAdmin` : toujours pour un `super_admin`) ;
  « Déconnexion ».
- *Bandeaux du site* (maintenance, annonces) **dans** la zone qui défile (TCK-572).
- *Toasts* (`ToastProvider`) et garde `GardeDoubleFacteur` posés par le layout.
- *Hauteur* `h-dvh` (TCK-503) : le dernier pixel n'est plus sous la barre d'adresse du téléphone.
- *Impersonation* (ADR-0055) : la console lit **toujours** avec le jeton de l'opérateur
  (`getOperatorToken`). La session (15 min, lecture seule, motif d'au moins 10 caractères, `MOTIF_MINIMUM`, phrase
  « CONSULTER ») s'ouvre depuis la fiche d'un utilisateur ; la **bannière** (« Lecture seule — vous
  voyez Takussan en tant que … jusqu'à … · Quitter ») est montée dans **`AppShell`**
  (`AppShell.tsx:243`), pas dans la console. « Quitter » ramène à la fiche de la personne dans la
  console.
- *Entrée vers la console depuis `/app`* : la ligne « Console plateforme · Administration de
  Takussan », au pied de la colonne de `/app`, pour tout détenteur de `platform.console.access`
  (`AppSidebar.tsx:1252`, TCK-610).

**Ce qui marche**

- **Le liseré et la barre sombre suffisent à savoir qu'on est dans la console** : on ne confond pas
  avec `/app`. La pastille « CONSOLE » à côté de la marque est nette.
- **Le filtrage par geste est juste et ne recopie pas la matrice** : le front lit
  `GET /api/admin/me/abilities`. Le `viewer` n'a que six entrées, toutes ouvertes.
- **La recherche globale est le meilleur outil de la coque** : rapide à lire, groupée, au clavier.
  Elle répond au besoin premier du support.
- **Accessibilité soignée** : lien d'évitement, anneaux mesurés, `aria-current`, pastilles avec un
  nom (« 2023 en attente »).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | bureau, `super_admin` | **Une colonne de 33 entrées sans architecture métier.** La navigation mesure **1 342 px pour 715 visibles** (`nav.scrollHeight`) : « Audit », « Système » et les gestes d'exploitation sont sous le pli. Les groupes ne disent pas le métier. « Opérations » mêle comptes (Agences, Utilisateurs, Super-admins), confiance (KYC, Modération), catalogue (Biens) et prospection (Radar). « Contenu » mêle référentiels (Tags, Enums, Quartiers) et communication (Annonces, Templates). « Plateforme » range « Demandes de droits » (conformité) à côté de « Feature flags ». Le **Radar** (10 pages, l'outil quotidien du support) n'est qu'une entrée, quand **Système** (5 pages techniques) en prend cinq (`SuperAdminSidebar.tsx:102-203`). |
| P1 | bureau et téléphone | **Le bouton flottant « Messagerie » est dans la console.** `ChatWidget` est monté par le layout racine (`app/layout.tsx:188`). Au bureau, il couvre la dernière tuile (« MRR en essai ») et la date de la dernière ligne d'activité (`accueil-super-bureau.png`, `accueil-super-bureau-bas.png`, bouton de 134 × 50 px à x = 1 291, y = 825). Au téléphone, c'est un **lien vers `/app/messages`** : un geste fait sortir de la console sans prévenir (`accueil-super-tel.png`). La console n'a pas de messagerie à elle. |
| P1 | tous les niveaux | **Le niveau de l'opérateur n'est dit nulle part.** Ni pastille, ni ligne du menu du compte, ni accueil ne disent « Lecture », « Support » ou « Super-admin ». Le `viewer` voit la même coque (« Espace plateforme ») que le super-admin, puis découvre ses limites par des refus (§ 2). Les libellés existent déjà (`superAdmin.operatorLevels` : « Lecture — Consulte la console… Ne touche à rien. »), mais seules la page des opérateurs et la fenêtre d'invitation les utilisent (`super-admins/page.tsx`, `InviteSuperAdminModal.tsx`). |
| P2 | impersonation | **Une session d'impersonation ouverte est invisible depuis la console.** La bannière n'est montée que dans `AppShell` (`AppShell.tsx:243`). Le docblock de `SuperAdminShell.tsx:31` le dit : c'est voulu pour la lecture, pas pour le signal. Un super-admin revenu dans l'onglet de la console pendant ses 15 minutes ne voit ni qu'une session est ouverte, ni qui il consulte, ni « Quitter ». |
| P2 | menu du compte, pied de colonne | **Trois sorties de la console sans le dire.** « Mon profil » mène à `/app/profile` (`UserMenu.tsx:83`). « Administration » mène à la console d'**agence** (`/app/agency/…`, `UserMenu.tsx:88`), un mot qui, dans la console de la plateforme, désigne autre chose. « Retour à l'espace perso » mène un opérateur sans agence à un espace « **Client** » : « Chercher un bien », « Mettre un bien en location », « Mes favoris » (`app-support-bureau.png`). Pour un chargé de support, cet « espace perso » n'existe pas. |
| P2 | téléphone | **Aucun accès direct aux gestes urgents.** Pas de barre d'onglets, un tiroir de 33 entrées (`tiroir-super-tel.png`). Atteindre la modération demande d'ouvrir le menu puis de faire défiler ; « Santé » est au fond du tiroir, sous le pli. C'est l'inverse de la décision 2 du porteur (alertes, KYC, modération et santé conçus pour le téléphone). |
| P2 | recherche | **La recherche ne trouve que des données, ni pages ni actions.** Dans `/app`, « Aller à… » cherche les pages, les actions et les éléments « À traiter » ; ici, taper « reversements » ne mène pas à la page des reversements. Elle est **absente pour le `viewer`** (`GlobalSearch.tsx:54`, `if (!permis) return null`) : il n'a aucun moyen de chercher une agence autrement que par la liste. La sous-ligne d'une agence est son **slug** (« dakar-immo »). |
| P2 | téléphone, accessibilité | **Le bouton « Rechercher » n'a pas de nom accessible au téléphone** : son libellé et sa touche sont en `hidden sm:inline` (`GlobalSearch.tsx:63-64`). L'arbre d'accessibilité rend un `button` sans nom. Cibles sous 44 px : « Ouvrir le menu » 36 × 36, « Langue » 54 × 28 (relevé à 390). |
| P3 | colonne | **Même icône pour « Super-admins » et « KYC »** (`ShieldCheck`, `SuperAdminSidebar.tsx:121` et `:123`). « Modération » et « Super-admins » se ressemblent aussi (bouclier). |
| P3 | libellés | **Anglicismes et jargon technique** : « Demandes d'upgrade », « Enums », « Templates », « Feature flags », « Reporting », « Jobs échoués », « Healthcheck », « Scheduler » (titre de page), « Audit cross-tenant », « Take rate », « MRR », « Annonces in-app ». |
| P3 | en-tête | **La marque est dite trois fois** : « TAKUSSAN CONSOLE » dans la barre, « CONSOLE TAKUSSAN / Espace plateforme » en tête de colonne, H1 « Console Takussan » sur l'accueil. Ces 70 px de colonne pourraient porter le niveau de l'opérateur. |

**Proposition — bureau**

1. **Une navigation à deux niveaux.** Un rail de familles (Accueil, Comptes, Argent, Confiance,
   Radar, Plateforme), puis la colonne de la famille active (ses pages, ses files avec pastilles) ;
   détail en § [Architecture](#architecture-de-la-console). Les 33 entrées deviennent 6 familles de
   3 à 8 pages, et rien ne passe sous le pli.
2. **Le niveau dans la coque** : sous le nom, au pied de la colonne ou dans la barre, une pastille
   « Super-admin », « Support » ou « Lecture », avec en infobulle l'aide déjà écrite
   (`operatorLevels.*.hint`).
3. **Bandeau d'impersonation dans la console aussi** : pendant une session, une bande ambre sous le
   liseré (« Vous consultez le compte d'Awa Ndiaye en lecture seule · fin à 14:32 · Ouvrir son
   espace · Quitter »), lue avec le jeton de l'opérateur.
4. **Retirer le bouton flottant de la console** (même décision que `/app`, famille 3, décision 6).
5. **« Aller à… » à la place de « Rechercher »** : une palette qui cherche **les pages** (pour tous
   les niveaux), **les files** (« 1 demande de passage en agence ») et, pour `support` et au-dessus,
   **les données** (le moteur actuel). Le `viewer` y trouve au moins les pages et les agences.
6. **Menu du compte de la console** : nom, e-mail, **niveau**, langue (le choix de langue quitte la
   barre), « Ma double authentification », « Ouvrir mon espace Takussan » (seulement si le compte
   en a un, avec le nom de l'espace), « Déconnexion ». « Administration » disparaît de la console.
7. Libellés en français : « Passages en agence », « Valeurs de référence », « Modèles de
   notification », « Fonctions activables », « Rapports », « Tâches en échec », « Santé »,
   « Planificateur », « Journal d'audit », « Taux de prélèvement », « Revenu mensuel récurrent ».

**Proposition — téléphone** *(seuls les gestes urgents ; le reste reste lisible)*

- **Barre d'onglets par niveau**, 4 destinations + « Menu » :
  `super_admin` : Accueil · Modération · KYC · Santé · Menu ;
  `support` : Accueil · Recherche · Modération · Radar · Menu ;
  `viewer` : Accueil · Agences · Santé · Menu.
  Pastilles de file sur Modération et KYC ; point rouge sur Santé quand un service est dégradé.
- En-tête de 56 px : titre de la page (règle de `/app`, TCK-2617), « Aller à », pas de choix de
  langue (il passe au menu du compte), liseré conservé.
- Tiroir « Menu » : les familles repliables, pas 33 lignes à plat.

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour C et B ; chaque approche est montrée
pour les trois niveaux ; mêmes lettres que le brief des maquettes)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Lin, colonne unique groupée** | Colonne claire de 256 px, six familles en titres repliables, lignes de 32 px, niveau au pied ; barre du haut claire avec « Aller à… » | Proche de `/app`, le moins de changement | ~26 lignes restent à parcourir ; la famille active ne se lit pas d'un coup d'œil |
| **B — ⚑ écart de charte : dense et sobre, deux niveaux** | Rail sombre de 56 px (familles), colonne sombre de 224 px (pages de la famille), pas de barre du haut, contenu pierre, texte de 13 px, lignes de 28 à 32 px | La plus dense : tout l'écran aux tables ; identité « outil interne » nette | Deuxième système visuel à maintenir ; écart avec les jetons mesurés de `/app` (ADR-0106) |
| **C — Lin, deux niveaux** *(recommandée)* | Même structure que B, en Lin : rail `--muted`, colonne `--card`, densité ×0,9 de `/app` ; « Aller à » en tête de colonne, compte et niveau au pied ; onglets par niveau au téléphone | Rien sous le pli ; mêmes primitives et jetons que `/app` ; le rail devient la barre d'onglets du téléphone | La distinction console / `/app` ne tient plus qu'au liseré, à la pastille et à la structure |
| **D — Lin, barre de familles en haut** | Six onglets de famille dans une barre de 48 px, colonne contextuelle à gauche | Familier (logiciels de gestion) | 48 px pris aux tables ; deux barres horizontales avec le liseré |

**Recommandation : C**, et B présentée côte à côte pour que le porteur tranche l'identité
(décision 1) indépendamment de la structure (décision 2).

**Ambition**

- **Une coque qui sait qui travaille.** Le chargé de support arrive sur sa file du jour (relances
  Radar dues, comptes à débloquer), le super-admin sur ses décisions, le `viewer` sur son rapport.
  La même coque, trois premiers écrans.
- **Pas de refus visible, jamais.** Tout lien que la coque, l'accueil ou une page tend à un opérateur
  mène à une page qui lui est ouverte. Une page atteinte par une URL hors de son niveau dit « Cette
  page est réservée aux super-administrateurs. Votre niveau : Support », en français, sans erreur
  rouge.

---

## 2. Accueil — `/super-admin`

Code : `app/(super-admin)/super-admin/page.tsx` (51 lignes, TCK-360 et TCK-1828),
`components/admin/super/ConsoleQueues.tsx` (144), `SystemMetricsGrid.tsx` (277),
`ConsoleRecentActivity.tsx` (103), `lib/queries/accueil-console.ts` (lectures serveur amorcées),
`lib/queries/super-admin-queues.ts` (les 4 files).

**Rôle business.** C'est la première page de chaque connexion et la seule que le `viewer` ouvre
vraiment. Elle doit répondre en cinq secondes : « la plateforme va-t-elle bien ? », « qu'est-ce qui
attend mon geste ? », « comment va l'affaire ? ». Ce qu'elle rapporte : un KYC validé dans la journée
(une agence qui publie plus tôt et paie son abonnement plus tôt), une panne vue avant qu'une agence
appelle, un reversement approuvé à l'heure (la confiance des bailleurs).

**Fonctions existantes : à garder**

- `<title>` « Console Takussan » ; H1 « Console Takussan » ; sous-titre « Vue plateforme — agences,
  utilisateurs, modération et revenu. »
- **L'ordre est le contenu** (TCK-360) : les files d'abord, l'état ensuite, l'activité en bas.
- **Files d'attente** (« Ce qui attend une décision. Chaque ligne mène à la vue où on la traite. ») :
  4 lignes, chacune avec icône, nom, description, **compte** (pastille + « 1 demande à traiter »,
  « 2023 signalements à trancher ») ou « Rien en attente », chevron ; lien vers la file **filtrée**
  (`?status=pending` pour les passages en agence). Files : Dossiers KYC → `/kyc` ; Demandes
  d'upgrade → `/agency-upgrade-requests?status=pending` ; Modération → `/moderation` ; Jobs
  échoués → `/system/jobs`. Comptes rafraîchis toutes les 60 s, squelette par ligne, erreur par ligne
  (« Compte indisponible » ou le message de l'API). Au téléphone, le libellé d'unité se cache et la
  description passe à la ligne.
- **État de la plateforme** : 12 tuiles **cliquables** (`StatCard` avec `href`) : Agences (total),
  Vérifiées (+ « 25 % de vérification »), Actives, Suspendues, Utilisateurs (+ « 179 actifs »),
  Biens publiés, En modération, Flux encaissé (« Loyers et réservations payés, hors cautions »),
  Volume d'affaires (30 j), Take rate (30 j) (+ frais plateforme), MRR des abonnements
  (+ « 4 abonnements payants »), MRR en essai. Les quatre dernières n'apparaissent que si l'API les
  rend. **Variation sur la période** (« +4,2 % sur 30 jours ») quand la période précédente est
  connue et non nulle. Grille de 4 colonnes dès `xl` (TCK-505), 2 dès `sm`, 1 au téléphone.
- **Activité récente** : les 5 dernières entrées du journal d'audit (événement traduit, auteur,
  date) et « Tout l'audit » → `/audit` ; vide « Aucune activité enregistrée ».
- **Lecture serveur amorcée** (TCK-1828) : files, métriques et activité arrivent avec la page ; une
  lecture en échec est reprise par le navigateur.

**Ce qui marche**

- **L'intention de TCK-360 est la bonne** : ce qui attend une décision passe avant les chiffres.
- **Chaque file mène à sa liste filtrée**, et chaque tuile est un lien.
- **Au premier écran du téléphone**, les quatre files sont visibles avec leur compte
  (`accueil-super-tel.png`).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `viewer`, `support` | **L'accueil s'ouvre sur des refus.** Les files ne sont pas filtrées par geste (`ConsoleQueues.tsx:51` les rend toutes, `SUPER_ADMIN_QUEUE_ORDER`). Pour le `viewer`, **les 4 files** affichent en rouge « Access reserved for super administrators. » ou « Your operator level does not allow this action. », et « Activité récente » aussi (`accueil-viewer-bureau.png`, `accueil-viewer-bureau-bas.png`). Pour le `support`, KYC, passages en agence et jobs sont en rouge, seule la modération se compte (`accueil-support-bureau.png`) ; « Activité récente » lit l'audit, réservé au `super_admin` (ADR-0047 § 1) : même refus attendu, non capturé. Le premier bloc de la page la plus vue est un mur d'erreurs. |
| P1 | `viewer`, `support` | **Des tuiles mènent à des pages fermées.** Utilisateurs → `/users` (fermé au `viewer`), Biens publiés et En modération → `/properties` (`super_admin` seul), Volume d'affaires → `/payouts`, Take rate → `/settings`, MRR en essai → `/plans` (`SystemMetricsGrid.tsx:192-273`). Relevé : le `viewer` arrive sur « Utilisateurs », avec ses filtres, puis « Your operator level does not allow this action. » (`users-viewer-bureau-refus.png`). |
| P1 | tous | **L'accueil ne dit pas si la plateforme va bien.** Aucune trace de la santé (base, cache, files de jobs, workers, planificateur, e-mail, SMS, WhatsApp, webhook de paiement, fournisseurs d'IA : 15 services relevés par `/system/health`), aucune alerte déclenchée, aucune file bloquée, aucune maintenance programmée. Pour savoir si « ça va », il faut ouvrir Système › Santé et lire 15 tuiles. C'est la première question d'un opérateur, et la seule raison d'ouvrir la console au téléphone. |
| P2 | `super_admin` | **Les files ne disent ni l'urgence ni l'âge, et il en manque.** « Rien en attente » prend la même place qu'une file de 2 023. Aucune ligne ne dit « le plus ancien attend depuis 6 jours ». Les files existent ailleurs, mais pas ici : paiements en échec et webhooks non appariés (`/payments`), reversements à approuver (`/payouts`), demandes de droits proches de leur échéance légale (`/privacy-requests`), relances Radar dues (pastille dans `RadarNav`), quartiers et équipements proposés (`/geo`, `/tags/proposals`), signalements de conversation (aucun écran, § Architecture). |
| P2 | modération | **Deux « modérations » qui ne comptent pas la même chose.** La file dit « 2023 signalements à trancher » : c'est l'union, mesurée dans `UnifiedModerationService.php:340-418`, des biens `pending_review`, des signalements de biens, des doublons et des avis en attente ou signalés. La tuile « En modération » dit **4** (les seuls biens `pending_review`). Les libellés sont presque identiques, la colonne affiche « 99+ ». Pour le `support`, « à trancher » est faux : il lit la file mais ne décide pas (ADR-0047 § 1). |
| P2 | activité | **« Activité récente » est illisible.** « Modification · User #3 · 1 janv. 2027 » : le nom de classe PHP et un identifiant à la place d'un nom (`ConsoleRecentActivity.tsx:97-102`, `causer_type.split('\\').pop()`). Pas d'objet (quoi a été modifié ?), pas de lien vers l'entrée. On ne peut rien en tirer. |
| P2 | tuiles | **Douze tuiles de même poids, sans hiérarchie ni période commune.** « Flux encaissé » est un cumul depuis toujours, posé à côté de trois chiffres sur 30 jours. « Agences (total) 4 · Actives 4 · Suspendues 0 » occupent une rangée pour dire une phrase. Aucune variation n'est affichée dans l'environnement (période précédente absente ou nulle) : rien ne dit « en hausse » ou « en baisse ». « Take rate », « MRR » : jargon. |
| P2 | téléphone | **2 405 px, soit trois écrans** (`super-admin-main.scrollHeight`), descriptions des files sur 3 lignes, 12 tuiles en une colonne de 88 à 108 px. Au téléphone, l'opérateur vient pour « une alerte, un KYC, une modération, la santé » : il n'a ni la santé ni les alertes, et doit faire défiler 1 600 px de chiffres qu'il ne vient pas lire. |
| P3 | en-tête | H1 « Console Takussan » et sous-titre génériques ; pas d'heure de dernière lecture (« à jour à 14:02 »), alors que les files se rafraîchissent seules. |

**Proposition — bureau** *(« ce qui brûle, ce qui attend, comment ça va », dans cet ordre)*

```
┌─ Bonjour Mariama ─────────────────── lundi 23 novembre · à jour à 14:02 ─ [Super-admin] ┐
│ ● Tout fonctionne · 15 services   │  ⚠ 1 alerte : Rafale d'échecs de jobs (il y a 12 min) › │  bandeau santé
├────────────────────────────────────────────────────────────────────┬──────────────────┤
│ À TRAITER                                         trié par urgence │ CE MOIS          │
│ ▸ KYC · Keur Immo Mbour · déposé il y a 3 j            [Examiner] │ Encaissé 297 M F │
│ ▸ Passage en agence · Fatou Sow (Thiès) · 1 j          [Examiner] │ Abonnements      │
│ ▸ Reversements · période d'octobre close · 12 agences  [Approuver]│   100 000 F/mois │
│ ▸ Paiements en échec · 3 · Wave                           [Voir]  │ Agences 4 · 1 ✓  │
│ ▸ Modération · 2 023 (14 biens, 2 009 avis) · + vieux 6 j [Ouvrir]│ Biens publiés 147│
│ ▸ Demandes de droits · 1 à échéance dans 4 j              [Ouvrir]│ [Rapports ›]     │
│   Rien en attente : tâches en échec · propositions de quartiers   │                  │
├────────────────────────────────────────────────────────────────────┴──────────────────┤
│ DERNIÈRES ACTIONS DE L'ÉQUIPE   Pape Ndiaye a débloqué le compte d'Awa Ndiaye · 13:40 › │
└───────────────────────────────────────────────────────────────────────────────────────┘
```

- **Bandeau santé** en tête : un seul état (« Tout fonctionne » / « 1 service dégradé : SMS » /
  « Maintenance programmée jeudi 22:00 »), et les **alertes déclenchées non acquittées** (§ 3).
- **« À traiter »** : une seule liste, **triée par urgence** (âge, échéance légale, montant), chaque
  ligne avec son **verbe** ; les files vides se replient en une ligne « Rien en attente : … » ;
  **filtrée par niveau** (le `support` voit modération en lecture, relances Radar, comptes signalés ;
  le `viewer` n'a pas cette colonne).
- **« Ce mois »** à droite : 4 à 6 chiffres sur **une même période**, chacun cliquable **vers une
  page ouverte au niveau**, puis « Rapports › ».
- **« Dernières actions de l'équipe »** : nom de l'auteur, verbe, objet, lien ; jamais
  « User #3 ».

**Proposition — téléphone** *(geste urgent)*

```
┌──────────────────────────────────┐
│ Accueil                   🔍  ⋯  │
├──────────────────────────────────┤
│ ● Tout fonctionne                │   ou  ⚠ SMS dégradé depuis 13:50 ›
│ ⚠ 1 alerte · Rafale d'échecs  ›  │
│                                  │
│ À TRAITER                        │
│ KYC · Keur Immo Mbour · 3 j    › │   ligne de 56 px, une action
│ Passage en agence · F. Sow     › │
│ Modération · 2 023             › │
│ + 3 autres                     › │
│                                  │
│ CE MOIS  297 M F · 4 agences   › │   une ligne, vers « Rapports »
├──────────────────────────────────┤
│ Accueil Modération KYC Santé Menu│
└──────────────────────────────────┘
```

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A et C)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — « Ce qui brûle, ce qui attend, comment ça va »** *(recommandée)* | Bandeau santé et alertes ; « À traiter » trié (2/3) ; « Ce mois » en liste (1/3) ; actions de l'équipe en bas | Répond aux trois questions dans l'ordre ; les files vides se replient | Demande à l'API une santé résumée et les comptes des nouvelles files |
| **B — ⚑ Tableau d'exploitation dense** | Trois colonnes de même poids : Santé (15 services), Files (table), Argent ; activité en bandeau | Tout d'un coup d'œil pour un écran de supervision | Remet les chiffres au rang de ce qui attend ; illisible au téléphone |
| **C — Un accueil par niveau** | Trois écrans : Lecture (rapport de la semaine), Support (sa journée : relances Radar, modération à lire), Super-admin (= A) | Chaque niveau voit d'abord son travail ; aucun refus possible | Trois mises en page à tenir ; à fondre dans A par filtrage |
| **D — Les files en cartes** | Une carte par file (gros compte, plus ancien, bouton), chiffres dessous | Très lisible | Une file vide prend la place d'une file pleine, le défaut d'aujourd'hui |

**Recommandation : A, filtrée par niveau comme C** (décision 3). États à montrer : chargement,
tout vide, lecture en échec (gris, « Réessayer »), `viewer`, `support`, incident.

**Ambition**

- **Un accueil par niveau** : le `viewer` voit un **rapport hebdomadaire** (santé, chiffres du mois
  et leur variation, agences arrivées, agences parties) ; le `support` voit **sa journée** (relances
  Radar dues, modération à lire, recherches récentes) ; le `super_admin` voit **ses décisions**.
- **Un résumé du matin** par e-mail ou WhatsApp au super-admin : « 3 KYC, 1 passage en agence,
  reversements d'octobre à approuver, tout fonctionne ». La console devient l'endroit où l'on agit,
  plus celui où l'on vérifie.

---

## 3. Alertes — `/super-admin/alerts`

Code : `app/(super-admin)/super-admin/alerts/page.tsx` (66 lignes),
`components/admin/super/alerts.tsx` (279 : `AlertRuleTable`, `AlertRuleDialog`, `AlertTestButton`) ;
API `routes/api/admin.php:280-284` (`alert-rules` : liste, création, modification, suppression,
test), modèle `AlertRule` (`event`, `channels_json`, `recipients_json`, `is_active`,
`last_triggered_at`, `failure_count`). Entrée de colonne « Alertes » (groupe Plateforme), sans geste :
`super_admin` seul.

**Rôle business.** Être prévenu, hors de la console, de ce qui ne doit pas passer inaperçu : une
impersonation, une agence suspendue, un effacement de compte, un reversement approuvé, une rafale
d'échecs de jobs, une file à l'arrêt, une santé dégradée, un webhook de paiement en échec. C'est
**l'astreinte** de Takussan, et la décision 2 du porteur en fait un geste du téléphone.

**Fonctions existantes : à garder**

- Titre « Alertes sensibles », sous-titre « Envoyez des alertes asynchrones pour les actions
  critiques de la plateforme. », bouton « Nouvelle règle ».
- *Table* « Règles d'alerte de la plateforme » : **Événement** (libellé traduit, et la clé technique
  dessous : « super_admin_impersonation_started »), **Canaux** (pastilles E-mail, Slack, Discord),
  **Échecs** (nombre d'envois en échec), **Actions** : « Tester » (envoie un test, devient « Test
  envoyé », affiche l'erreur s'il est refusé, TCK-2216), « Éditer », « Supprimer » (double
  confirmation : taper « SUPPRIMER »). Relevé sur une règle créée puis supprimée
  (`alertes-super-bureau-table.png`).
- *Dialogue* « Nouvelle règle » / « Modifier la règle » (`alertes-super-bureau-dialogue.png`) :
  **Événement** dans un catalogue fermé de **29 événements** fourni par l'API (la saisie libre était
  refusée en 422, TCK-600) ; **Canaux** en boutons bascule (E-mail coché par défaut, Slack,
  Discord), « Enregistrer » désactivé sans canal ; **Emails** et **Webhooks** en texte libre
  séparé par des virgules ; erreur de l'API sous le formulaire. Une règle créée est active ; une
  modification ne renvoie pas `is_active` (TCK-1242).
- *États* : squelette (3 lignes) ; erreur avec « Réessayer » ; vide « Aucune règle d'alerte · Créez
  une règle pour être prévenu par email ou webhook… » avec « Nouvelle règle ».
- *Catalogue des événements* (`superAdmin.alerts.events`) : actions des opérateurs (impersonation,
  agence suspendue ou rétablie, compte bloqué, réactivé ou effacé, mot de passe ou double
  authentification réinitialisés, sessions révoquées, export de données, opérateur invité ou retiré,
  paramètre, drapeau ou intégration modifiés), argent (reversement approuvé, payé, annulé, période
  close ; échec d'un job d'argent ou de bail), exploitation (rafale d'échecs de jobs, file à
  l'arrêt, santé dégradée, échec d'un webhook authentifié), Radar (annonce source disparue,
  retrait proposé).

**Ce qui marche**

- Le catalogue fermé, la double confirmation de suppression et le bouton « Tester » : on ne pose
  pas une règle à l'aveugle.
- L'état vide dit quoi faire.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | page et menu | **« Alertes » ne montre aucune alerte.** La page règle des **envois**. Elle ne dit ni ce qui a sonné, ni quand, ni si c'est réglé. `last_triggered_at` et `is_active` sont rendus par l'API et typés côté front (`types/super-admin.ts:669-670`), mais **ni affichés ni modifiables** : une règle désactivée paraît active, et une règle qui n'a jamais sonné ne se distingue pas d'une règle qui sonne chaque heure. Pour l'opérateur au téléphone, la page n'a rien à lui montrer. Il n'existe **aucun journal** des déclenchements, ni dans la console ni à l'API (le modèle ne garde que la dernière date et un compteur d'échecs). |
| P2 | dialogue | **Canaux et destinataires ne se correspondent pas.** On coche « Slack », puis on remplit un champ « Webhooks » commun, sans savoir lequel des deux canaux il sert. Les destinataires se tapent séparés par des virgules, sans aide ni contrôle visible avant l'envoi. Les destinataires **n'apparaissent pas** dans la table : on ne sait pas qui est prévenu sans ouvrir chaque règle. « Emails », « Webhooks » : anglicismes. |
| P2 | `viewer`, `support` | **Ouverte par URL, la page propose « Nouvelle règle » à qui ne peut rien**, puis « Erreur de chargement. Access reserved for super administrators. » et « Réessayer » (`alertes-viewer-bureau-refus.png`). La page ne lit aucun geste (`alerts/page.tsx:34`). |
| P2 | catalogue | **29 événements à plat**, sans regroupement (sécurité des comptes, argent, exploitation, Radar) ni description (« Rafale d'échecs de jobs » : combien, en combien de temps ?). La **clé technique** s'affiche sous chaque libellé dans la table. |
| P3 | page | `<title>` générique « Takussan — Immobilier au Sénégal » (page client sans `generateMetadata`) ; titre « Alertes sensibles » ≠ entrée « Alertes » ; « Tester » ne dit pas à qui part le test ; « Échecs » sans explication (échecs d'**envoi**, pas d'événements). |

**Proposition — bureau**

- **Deux onglets** : **« Déclenchées »** (le journal : événement, quand, objet, destinataires
  prévenus, état « À voir » / « Vu par Mariama Diallo à 14:05 », filtres par famille) et
  **« Règles »** (la table actuelle, enrichie : **Active** en interrupteur, **Dernière fois**
  « il y a 3 h » / « jamais », **Prévenus** « ops@takussan.sn + 1 »). Il faut à l'API un journal
  des déclenchements et l'acquittement : ticket API à part.
- **Dialogue par famille** : l'événement dans une liste groupée avec une phrase d'explication ;
  **un bloc par canal coché** (E-mail → adresses en jetons validés ; Slack → URL du webhook Slack ;
  Discord → URL du webhook Discord) ; « Envoyer un test à ces destinataires ».
- Libellés : « Alertes », « Règles d'alerte », « Adresses e-mail », « Adresse du webhook ».

**Proposition — téléphone** *(geste urgent)* : l'onglet « Déclenchées » seul, en cartes
(« ⚠ Rafale d'échecs de jobs · il y a 12 min · 47 échecs en 10 min · [Voir les tâches] [Marquer
vu] ») ; les règles restent lisibles, sans édition au téléphone.

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Deux onglets « Déclenchées · Règles »** *(recommandée)* | Journal (quand, événement, détail, prévenus, état, « Marquer vu ») ; règles avec Active, Dernière fois, Prévenus ; dialogue par canal | La page montre enfin des alertes ; le téléphone a son geste ; les règles restent à côté | Ticket API : journal des déclenchements et acquittement |
| **B — Journal sur l'accueil, règles dans Paramètres** | Panneau « Alertes » ouvert depuis le bandeau de l'accueil ; « Paramètres › Règles d'alerte » | Une page de moins ; l'alerte est là où l'on arrive | Pas d'adresse à partager (« regarde l'alerte de 13:50 ») ; règles éloignées de leurs effets |
| **C — Les règles en matrice** | Événements groupés × canaux (cases) ; destinataires fixés une fois par canal ; journal en second onglet | Vue d'ensemble de la couverture ; fin de la saisie répétée des adresses | Suppose des destinataires communs par canal, ce que le modèle actuel ne fait pas (un jeu par règle) |

**Recommandation : A** (décision 4) ; C peut devenir l'onglet « Règles » de A si les destinataires
se partagent.

**Ambition** : **l'alerte qui se résout seule** : quand la santé revient, l'alerte passe en « Réglée
à 14:20 », et l'accueil n'affiche plus que ce qui reste ouvert.

---

## 4. Entrée — garde, double facteur, première activation

Code : `app/(super-admin)/super-admin/layout.tsx` (95 lignes), `components/auth/EntreeConsoleDoubleFacteur.tsx`
(46), `GardeDoubleFacteur`, `lib/double-facteur.ts`, `app/onboarding/super-admin/page.tsx` et
`components/super-admin/SuperAdminOnboardingWizard.tsx` (survol).

**Fonctions existantes : à garder**

- *Garde serveur* : sans jeton d'opérateur → `/auth/login?redirect=%2Fsuper-admin` (l'URL demandée
  revient après la connexion, TCK-166) ; double facteur à configurer → détour
  (`configurationDoubleFacteurExigee`, TCK-264/589) ; lecture des gestes ; **refus faute de second
  facteur** → écran dédié au lieu d'un renvoi muet (TCK-1203) ; sans
  `platform.console.access` → `/app`. `noindex`, `nofollow` (TCK-926).
- *Écran « Confirmez que c'est bien vous »* (`EntreeConsoleDoubleFacteur`, lu au code) : barre de
  marque, icône bouclier, « La console de la plateforme demande, pour cette session, un code de
  votre application d'authentification. Saisissez-le pour continuer. », champ de code ; « Annuler »
  → `/app`. Compte sans double facteur : `EnrolementDoubleFacteurExige` (motif « superAdmin »).
- *Connexion relevée* : « Utiliser un e-mail et un mot de passe » → e-mail, mot de passe → « Entrez
  le code à 6 chiffres… » (ou « Utiliser un code de récupération ») → la console.
- *Première activation* (`/onboarding/super-admin`) : assistant d'enrôlement de la double
  authentification d'un opérateur coopté ; renvoi vers la console une fois confirmé.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | première activation | **Un `viewer` ou un `support` coopté lit « Activation super-admin » et « Le rôle super-admin vient d'être attaché à votre compte. »** (`superAdmin.onboarding.*`). L'invitation porte le niveau (ADR-0047 § 4), l'écran l'ignore. On annonce à un associé en lecture qu'il est super-admin. |
| P3 | connexion | L'écran de connexion propose d'abord le **numéro de téléphone et un code SMS** ; l'opérateur, qui entre par e-mail, mot de passe et TOTP, doit chercher « Utiliser un e-mail et un mot de passe ». La redirection d'un anonyme mène à `/auth/login` sans langue. (Famille 2 : à reprendre là.) |
| P3 | erreurs | Les refus de l'API s'affichent dans la **langue du navigateur**, pas dans celle de l'interface : le code `auth.super_admin_required` est rendu, mais le front n'a pas de clé pour lui et affiche le `message` (voir les limites). |

**Proposition** : l'écran « Confirmez que c'est bien vous » prend le **liseré et la pastille
« Console »** pour qu'on sache où l'on entre, et dit le **niveau** (« Vous entrez dans la console en
tant que Support ») ; l'activation nomme le niveau reçu (« Activation de votre accès Support à la
console ») et liste ce qu'il permet (`operatorLevels.*.hint`).

**Approches de maquette** *(survol ; bureau 1440, téléphone 390 pour l'écran de preuve)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Aux couleurs de la console** *(recommandée)* | Liseré et pastille « CONSOLE », niveau nommé ; activation « de votre accès Support » ; page réservée dans la coque, en français | On sait où l'on entre et avec quel niveau | Un écran d'entrée de plus à tenir hors de la famille 2 |
| **B — Écrans d'entrée de `/app`** | Carte centrée de la famille 2, seule la mention du niveau ajoutée | Un seul système d'écrans d'entrée | La console ne se distingue pas avant d'y être |

---

## Architecture de la console

### Inventaire actuel — les 49 pages

Dérivé de `find src/app/(super-admin) -name page.tsx` (49) et de `NAV_GROUPS`
(`SuperAdminSidebar.tsx:102`) : **33 pages ont une entrée de colonne, 16 s'atteignent par un onglet
ou un lien**. Colonne « Niveau » : le geste de l'entrée de colonne (ou de la page pour le Radar) ;
« SA » = sans geste, donc `super_admin` seul. Colonne « Famille » : **le découpage du porteur
(2026-11-23)**, renuméroté 08 à 13 ; un déplacement proposé est noté « → » et revient au porteur
(décision 12). Seuls les écrans du Radar et quelques gestes de fiche (utilisateurs, agences, IA)
lisent le niveau ; la plupart des pages se fient à l'API, qui refuse (§ Transversal).

| Page | Ce qu'elle est | Accès | Niveau | Famille proposée |
|---|---|---|---|---|
| `/super-admin` | Accueil : files, 12 chiffres, activité | colonne | tous | **08** |
| `/alerts` | Règles d'envoi d'alertes (e-mail, Slack, Discord) | colonne | SA | **08** |
| `/reports` | Rapports : croissance, MRR/ARR, cohortes, entonnoir, export CSV | colonne | viewer+ | **08** (proposé, décision 5) |
| `/agencies` | Liste des agences : vérifier, suspendre | colonne | viewer+ | 09 |
| `/agencies/[id]` | Fiche d'agence : santé, biens, abonnement, membres, KYC | lien | viewer+ (sans KYC ni membres) | 09 |
| `/agency-upgrade-requests` | Demandes de passage en agence (individuelle → standard) | colonne | SA | 09 |
| `/agency-upgrade-requests/[id]` | Une demande : examiner, approuver, refuser | lien | SA | 09 |
| `/kyc` | File KYC des agences, instruite sans quitter la file | colonne | SA | 09 |
| `/users` | Recherche transverse, gestes de support, impersonation | colonne | support+ | 09 |
| `/users/[id]` | Fiche d'utilisateur : sessions, activité, cycle de vie | lien | support+ | 09 |
| `/super-admins` | Opérateurs : coopter, niveaux, retirer | colonne | SA | 09 |
| `/privacy-requests` | Registre des demandes de droits (accès, effacement…) | colonne | SA | 09 |
| `/payments` | Paiements en échec ou en retard, webhooks des fournisseurs | colonne | SA | 10 |
| `/payouts` | Reversements : clôturer une période, approuver, marquer payé | colonne | SA | 10 |
| `/plans` | Plans d'abonnement, commissions, quotas | colonne | SA | 10 |
| `/credits` | Portefeuilles de crédits des espaces | colonne | SA | 10 |
| `/credits/[agencyId]` | Un portefeuille : lots, ajustements motivés | lien | SA | 10 |
| `/boosts` | Mise en avant : boosts du parc (onglet 1) | colonne | SA | 10 |
| `/boosts/catalogue` | Catalogue des offres de mise en avant (onglet 2) | onglet | SA | 10 |
| `/boosts/stats` | Statistiques des emplacements (onglet 3) | onglet | SA | 10 |
| `/boosts/agences` | Agences mises en avant (onglet 4) | onglet | SA | 10 |
| `/moderation` | File de modération : biens et avis | colonne | support (lecture)+ | 11 |
| `/properties` | Catalogue transverse des biens | colonne | SA | 11 |
| `/tags` | Tags et équipements (référentiel) | colonne | SA | 11 |
| `/tags/proposals` | Équipements proposés par les annonces | colonne (enfant) | SA | 11 |
| `/geo` | Quartiers proposés et approuvés, photos de quartier | colonne | SA | 13 (→ 11 proposé) |
| `/enums` | Valeurs métier (listes de référence) | colonne | SA | 13 (→ 11 proposé) |
| `/announcements` | Annonces affichées dans l'application, ciblées | colonne | SA | 11 |
| `/templates` | Modèles de notification FR/EN/WO (e-mail, SMS, push) | colonne | SA | 11 |
| — *(aucune page)* | **Signalements de conversation** : `GET /api/admin/conversation-reports` existe (`admin.php:209-210`, ADR-0114 § 2), **aucun écran** | — | SA | 11 |
| `/radar` | Annonces repérées : file de travail, saisie rapide | colonne | support+ | 12 |
| `/radar/[id]` | Une annonce : relire, doublon, écarter | lien | support+ | 12 |
| `/radar/advertisers` | Annonceurs : à contacter, en attente, à relancer | onglet | support+ | 12 |
| `/radar/advertisers/[id]` | Un annonceur : message, issue | lien | support+ | 12 |
| `/radar/advertisers/[id]/publish` | Publier pour un annonceur | lien | SA (`radar.publish`) | 12 |
| `/radar/targets` | Cibles de la collecte | onglet | support+ | 12 |
| `/radar/targets/[id]` | Une cible et ses annonces | lien | support+ | 12 |
| `/radar/targets/revisions` | Révisions des cibles par l'IA | lien | support+ | 12 |
| `/radar/collecte` | Collecte automatique : sites lus et passages | onglet | support+ | 12 |
| `/radar/observatory` | Observatoire du marché | onglet | support+ | 12 |
| `/system` | Page d'index : 4 liens vers les écrans techniques + paramètres | colonne | viewer+ | 13 (à retirer) |
| `/system/health` | Santé : 15 services, files, échecs sur 24 h | colonne | viewer+ | 13 |
| `/system/jobs` | Tâches en échec : trace, rejeu | colonne | SA | 13 |
| `/system/scheduler` | Planificateur : tâches et dernières exécutions | colonne | viewer+ | 13 |
| `/system/maintenance` | Fenêtre de maintenance, prévenir les utilisateurs | colonne | SA | 13 |
| `/settings` | Paramètres de la plateforme (devises, sessions opérateur) | colonne | SA | 13 |
| `/feature-flags` | Fonctions activables, segments, exceptions | colonne | SA | 13 |
| `/integrations` | Fournisseurs de paiement, de messagerie, d'e-mail | colonne | SA | 13 |
| `/ai` | Intelligence artificielle : ce qui tourne, modèle, coût | colonne | SA (`ai.view`) | 13 |
| `/audit` | Journal d'audit transverse | colonne | SA | 13 |

Total : 49 pages, plus un écran manquant.

**Ce que voit chaque niveau aujourd'hui** (colonne) : `viewer` 6 entrées (Console, Reporting,
Agences, Système, Santé, Planificateur) · `support` 9 (+ Utilisateurs, Modération, Radar) ·
`super_admin` 33.

### Constats d'architecture

| Sév. | Où | Constat |
|---|---|---|
| P1 | confiance | **Les signalements de conversation n'ont aucun écran.** Un utilisateur peut signaler un fil (TCK-2859), l'API les liste au super-admin, mais rien ne les montre. ADR-0114 § 2 le met « hors périmètre » ; le signalement part donc dans le vide, et l'utilisateur qui l'a envoyé croit avoir été entendu. À trancher en famille 11 (décision 6). |
| P2 | pages | **La plupart des pages ne lisent pas le niveau avant de se rendre.** Seuls les écrans du Radar et quelques gestes de fiche (`users/page.tsx`, `user-detail.tsx`, `agency-detail.tsx`, `UserLifecycleActions.tsx`, l'IA) lisent `usePlatformAbilities`. Les autres, atteintes par un lien de l'accueil (§ 2) ou par une URL, se rendent (titre, filtres, « Nouvelle règle »), puis l'API refuse et la page affiche l'erreur brute (`users-viewer-bureau-refus.png`, `alertes-viewer-bureau-refus.png`). |

### Proposition — six familles, deux niveaux de navigation

```
RAIL (familles)      COLONNE DE LA FAMILLE ACTIVE
⌂ Accueil            Accueil · Alertes ●1 · Rapports
👥 Comptes            Agences · Passages en agence ①· KYC ③ · Utilisateurs · Opérateurs · Demandes de droits
F  Argent             Paiements ③ · Reversements · Abonnements · Crédits · Mise en avant
🛡 Confiance          Modération ⁹⁹⁺ (Biens · Avis · Conversations) · Biens · Référentiels · Annonces · Modèles de notification
◎ Radar              Annonces · Annonceurs ⑤ · Cibles · Collecte · Observatoire
⚙ Plateforme         Santé ● (État · Tâches en échec · Planificateur) · Maintenance · Paramètres · IA · Journal d'audit
```

**Fusions et scissions proposées**

| Aujourd'hui | Proposé | Pourquoi |
|---|---|---|
| Système : 5 pages (`/system` index, `health`, `jobs`, `scheduler`, `maintenance`) | **Santé** à 3 onglets (État · Tâches en échec · Planificateur) + **Maintenance** ; `/system` redirige vers Santé | L'index n'est qu'un sommaire ; santé, échecs et planificateur se lisent ensemble pendant un incident. La maintenance est un geste, pas un état. |
| Paramètres, Fonctions activables, Intégrations : 3 entrées | **Paramètres** à 3 onglets (Plateforme · Fonctions activables · Intégrations) | Trois réglages de la plateforme, rares, réservés au super-admin. |
| Tags, Équipements proposés (famille 11), Quartiers proposés, Enums (famille 13 pour le porteur) : 4 entrées | **Référentiels** à 4 onglets (Équipements et tags · Quartiers · Propositions ⑤ · Valeurs métier), en famille 11 | Même geste : tenir les listes que les agences utilisent ; les propositions sont une file. **Déplace `/geo` et `/enums` de 13 vers 11 : décision 12.** |
| Modération (biens, avis) + signalements de conversation sans écran | **Modération** à 3 onglets (Biens · Avis · Conversations) | Une seule file de confiance ; l'écran manquant y trouve sa place. |
| Radar : 1 entrée, 5 onglets internes, 10 pages | **Inchangé à l'intérieur** ; la famille Radar montre ses 5 espaces dans la colonne ; Observatoire reste au Radar | L'outil quotidien du support a sa famille ; ses onglets restent sa navigation. |
| Alertes (règles seules) | **Alertes** dans Accueil, à 2 onglets (Déclenchées · Règles) | § 3 : on vient voir ce qui a sonné ; les règles sont un réglage de cette page. |
| Reporting (groupe Vue d'ensemble) | **Rapports** dans Accueil | La page du `viewer` ; voisin naturel de l'accueil (décision 5). |
| Mise en avant : 4 onglets | Inchangé | Déjà groupé. |

**Ce que voit chaque niveau, proposé**

| Niveau | Familles du rail | Entrées |
|---|---|---|
| `viewer` | Accueil · Comptes · Plateforme | Accueil, Alertes (lecture), Rapports · Agences · Santé (État, Planificateur) |
| `support` | Accueil · Comptes · Confiance · Radar · Plateforme | + Utilisateurs · Modération (lecture) · Radar (5 espaces) |
| `super_admin` | les six | tout |

Une famille sans entrée pour le niveau disparaît du rail : pas de famille vide, pas de lien refusé.

---

## Navigation de la famille — bureau et téléphone

**Aujourd'hui, au bureau** : barre du haut sombre (marque, recherche, langue, compte), colonne
sombre de 33 entrées en 5 groupes qui défile, contenu sur fond `--muted`, bouton flottant
« Messagerie » en bas à droite. L'accueil ouvre sur 4 files, 12 tuiles et 5 lignes d'audit.

**Aujourd'hui, au téléphone** : barre du haut (menu, marque, loupe sans nom, langue, avatar),
tiroir de 33 entrées, pas d'onglets ; le bouton flottant mène à `/app/messages`.

**Parcours relevés et leur coût**

| Tâche | Aujourd'hui | Proposé |
|---|---|---|
| Super-admin, téléphone : la plateforme va-t-elle bien ? | Menu → défiler → Système › Santé → lire 15 tuiles : 3 gestes + lecture | Accueil : bandeau « Tout fonctionne » : 0 geste |
| Super-admin, téléphone : valider un KYC | Accueil → « Dossiers KYC » (si visible) ou Menu → KYC : 2 gestes | Onglet « KYC » (pastille) → le dossier : 2 gestes, depuis n'importe quelle page |
| Super-admin : voir ce qui a déclenché une alerte | Impossible dans la console (e-mail, Slack seulement) | Accueil → bandeau « 1 alerte » → l'alerte : 1 geste |
| Super-admin, impersonation ouverte, de retour dans la console | Rien ne la signale ; il faut aller dans `/app` pour « Quitter » | Bandeau ambre de la console → « Quitter » : 1 geste |
| `viewer` : ouvrir la console | Accueil : 4 files et l'activité en erreur rouge ; 6 tuiles mènent à des refus | Accueil du `viewer` : santé, chiffres, rapports, rien de refusé |
| `support` : retrouver un utilisateur par son numéro | `Ctrl K` → numéro : 1 geste (bien) | Inchangé ; « Aller à » trouve aussi les pages |
| Super-admin : aller à « Journal d'audit » | Colonne : défiler sous le pli → Audit : 2 gestes | Rail « Plateforme » → Journal d'audit : 2 gestes, sans défilement |
| Super-admin : lire l'observatoire du Radar | Colonne → Radar → onglet Observatoire : 2 gestes | Rail « Radar » → Observatoire : 2 gestes |

**Proposé — la coque des maquettes des familles 08 à 13** (fixée par le brief des maquettes, section
« Coque »)

```
BUREAU (1440)                                                    TÉLÉPHONE (390)
▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔ liseré 4 px ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔        ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔
┌──┬────────────────┬──────────────────────────────────────┐   ┌──────────────────────────┐
│⌂ │ Accueil        │ Accueil                 🔍 Aller à ⌘K │   │ Titre de la page   🔍  ⋯ │ 56
│👥│  Accueil       │                                      │   ├──────────────────────────┤
│F │  Alertes    ●1 │   contenu                            │   │                          │
│🛡│  Rapports      │   (tables pleine largeur)            │   │   contenu                │
│◎ │                │                                      │   │                          │
│⚙ │                │                                      │   ├──────────────────────────┤
│  │ (MD) Mariama ⇕ │                                      │   │ ⌂  🛡  ✓  ♥  ☰          │ 64
│  │ Super-admin    │                                      │   └──────────────────────────┘
└──┴────────────────┴──────────────────────────────────────┘
 rail 56 · colonne 224                                          onglets par niveau (§ 1)
```

---

## Transversal

- **Le geste avant le lien.** La coque filtre par geste, mais l'accueil, les tuiles et la plupart
  des pages ne le font pas. Règle proposée pour toute la refonte : **un composant ne rend un lien,
  une file ou un bouton que si le niveau peut le suivre** (`usePlatformAbilities().can`), et chaque
  page déclare son geste et rend un état « réservé » propre quand il manque.
- **Les erreurs de lecture ressemblent à des refus, et inversement.** Un refus (403) devrait se
  lire « réservé à … », une panne « momentanément indisponible · Réessayer ». Aujourd'hui, les deux
  donnent le même texte rouge.
- **La console parle anglais et technique** : upgrade, enums, templates, feature flags, reporting,
  jobs, healthcheck, scheduler, take rate, MRR, cross-tenant, in-app, rollout, providers. La console
  est un outil interne, mais le français vaut aussi pour l'équipe ; les sigles métier (MRR) peuvent
  rester en infobulle.
- **Identité** : la console est la seule surface sombre du produit (barre et colonne). Le porteur
  la tranche sur maquettes (décision 1).
- **Données de démo** : non comptées (voir les limites).

---

## Synthèse

**Chantiers classés**

| # | Chantier | Pages | Sév. max | Effort | Pourquoi d'abord |
|---|---|---|---|---|---|
| A | **Accueil par niveau** : bandeau santé et alertes, « À traiter » trié et filtré par geste, « Ce mois », actions de l'équipe lisibles | `/super-admin` | P1 | M | La page la plus vue ; ferme 3 P1 |
| B | **Architecture et coque** : rail de six familles, colonne de la famille, niveau affiché, bandeau d'impersonation, « Aller à », menu du compte de la console, onglets du téléphone par niveau | coque | P1 | L | Cadre des maquettes des familles 09 à 13 |
| C | **Alertes** : journal des déclenchements (ticket API), règles actives ou non, dernière fois, destinataires, dialogue par canal | `/alerts` | P1 | M | L'astreinte ; geste urgent du téléphone |
| D | **Le geste avant le lien** : files, tuiles, boutons et pages filtrés par geste ; état « réservé » propre | toutes | P1 | M | Le `viewer` et le `support` tombent sur des refus |
| E | **Fusions** : Santé (3 onglets), Paramètres (3), Référentiels (4), Modération (3, dont Conversations) | 13, 11 | P1 | L | 33 entrées deviennent ~26 dans six familles |
| F | **Entrée** : niveau dit à l'activation et à la preuve de double facteur | entrée | P2 | S | Petit, juste |

**Comptes** : 4 pages auditées (coque, accueil, alertes, entrée) et l'inventaire des 49 pages.
**P0 = 0 · P1 = 8 · P2 = 15 · P3 = 7.**
Détail : coque 3 P1 · 5 P2 · 3 P3 ; accueil 3 P1 · 5 P2 · 1 P3 ; alertes 1 P1 · 3 P2 · 1 P3 ;
entrée 0 P1 · 1 P2 · 2 P3 ; architecture 1 P1 · 1 P2.

**Correctifs qui n'attendent pas de maquette** (sans choix de design) :

- filtrer les files, tuiles et « Activité récente » de l'accueil par geste (A, D) ;
- retirer `ChatWidget` de `/super-admin` (B) ;
- donner un nom accessible au bouton de recherche au téléphone (B) ;
- remplacer « User #3 » par le nom de l'auteur (A) ;
- donner un `<title>` à `/alerts` (C) ;
- nommer le niveau sur l'écran d'activation (F) ;
- distinguer les icônes de KYC et des opérateurs (B).

## Décisions qui reviennent au porteur

1. **L'identité de la console.**
   a) **Charte Lin, deux niveaux** (approche C du § 1) : rail et colonne **clairs** (lin), liseré
   terracotta et pastille « Console » gardés, densité du bureau ×0,9 et jetons de `/app`
   (ADR-0107) ; tables plus serrées que `/app` (lignes de 40 px).
   b) **⚑ Console dense et sobre** (approche B du § 1) : rail et colonne sombres (encre `#1f1812`), fond
   neutre pierre, texte de 13 px, lignes de 32 px, accents terracotta réservés aux pastilles et à
   l'actif, chiffres en chasse fixe.
   c) **Charte Lin, colonne unique** (approche A du § 1) : la colonne actuelle, mais claire, groupée en six
   familles repliables.
   **Recommandation : a.** Elle reprend les primitives et les jetons déjà mesurés au pixel pour
   `/app` : un seul système à maintenir. Le signal « console » tient au liseré, à la pastille et à
   la structure à deux niveaux, pas à la couleur de fond. b se justifie si l'équipe passe ses
   journées dans des tables : c'est le cas du seul `support`, à voir sur maquette.

2. **La structure de navigation.**
   a) Rail de six familles + colonne de la famille active.
   b) Colonne unique groupée en six familles repliables.
   c) Barre du haut à six onglets de famille + colonne contextuelle.
   **Recommandation : a.** Rien sous le pli, la famille active est toujours lisible, et le rail
   devient la barre d'onglets au téléphone. c prend 48 px de hauteur à des tables qui en manquent.

3. **Le rôle de l'accueil.**
   a) « Ce qui brûle, ce qui attend, comment ça va » : bandeau santé et alertes, une liste « À
   traiter » triée et filtrée par niveau, « Ce mois » à droite.
   b) Un tableau d'exploitation en trois colonnes de même poids (Santé · Files · Argent).
   c) Trois accueils distincts par niveau (rapport pour le `viewer`, journée pour le `support`,
   décisions pour le `super_admin`).
   **Recommandation : a, avec le filtrage par niveau de c.** Une seule page à maintenir, qui
   s'adapte au niveau ; b remet les chiffres au même rang que ce qui attend.

4. **Les alertes.**
   a) Une page « Alertes » à deux onglets (Déclenchées · Règles), résumée par le bandeau de
   l'accueil ; un ticket API pour le journal et l'acquittement.
   b) Le journal sur l'accueil seul ; les règles rejoignent Paramètres.
   c) Garder la page de règles telle quelle, renommée « Règles d'alerte », et ajouter seulement
   « Active » et « Dernière fois ».
   **Recommandation : a.** C'est le seul choix qui donne au téléphone quelque chose à montrer
   (décision 2 du porteur). c est le correctif minimal si l'API n'est pas ouverte.

5. **Où ranger « Rapports » (l'actuel « Reporting »).** Le découpage du 2026-11-23 met « reports »
   en famille 11 (contenu et confiance) ; or `/super-admin/reports` est le **reporting financier**
   (croissance, MRR, cohortes), et le « signalement » de la famille 11 n'a pas d'écran (décision 6).
   a) « Rapports » dans la famille Accueil (08), avec l'accueil et les alertes.
   b) « Rapports » dans Plateforme (13).
   c) « Rapports » et Observatoire du Radar réunis en une page « Marché et rapports ».
   **Recommandation : a.** C'est la page du `viewer`, et le prolongement de « Ce mois ». L'audit
   détaillé de la page peut rester en famille 10 (argent), qui en a la lecture métier.

6. **Les signalements de conversation (aucun écran).**
   a) Un onglet « Conversations » dans Modération (famille 11), au super-admin seul, sans contenu
   des messages (ADR-0114).
   b) Une page à part « Signalements ».
   c) Rester hors périmètre (ADR-0114 § 2).
   **Recommandation : a.** Un signalement qu'aucun écran ne montre est pire qu'aucun bouton
   « Signaler ».

7. **Système et réglages.**
   a) Santé à 3 onglets (État · Tâches en échec · Planificateur) + Maintenance ; Paramètres à
   3 onglets (Plateforme · Fonctions activables · Intégrations) ; `/system` redirige.
   b) Garder les 5 pages Système et les 3 entrées de réglages.
   c) Tout réunir dans une page « Plateforme » à 7 onglets.
   **Recommandation : a.** Ce qui se lit ensemble en incident est réuni ; ce qui se règle rarement
   aussi. c mêle un état surveillé et des réglages rares.

8. **Le Radar dans la navigation.**
   a) Une famille à part entière, ses 5 espaces dans la colonne, ses pages inchangées.
   b) Une entrée dans « Confiance » ou « Comptes », ses onglets internes comme aujourd'hui.
   c) Scinder l'Observatoire vers « Rapports ».
   **Recommandation : a.** C'est l'outil quotidien du support ; l'Observatoire lit les données du
   Radar et reste avec lui.

9. **Les onglets du téléphone.**
   a) Par niveau : `super_admin` Accueil · Modération · KYC · Santé · Menu ; `support` Accueil ·
   Recherche · Modération · Radar · Menu ; `viewer` Accueil · Agences · Santé · Menu.
   b) Les mêmes pour tous (Accueil · Alertes · Santé · Menu).
   c) Pas d'onglets, un tiroir organisé par familles.
   **Recommandation : a.** Les gestes urgents de la décision 2 sont à un geste, et chaque niveau ne
   voit que ce qu'il peut ouvrir.

10. **Le bouton flottant « Messagerie » dans la console.**
    a) Retiré de `/super-admin`.
    b) Gardé, déplacé.
    **Recommandation : a.** La console n'a pas de messagerie ; au téléphone, il en fait sortir.

11. **La sortie vers `/app`.**
    a) « Ouvrir mon espace Takussan » dans le menu du compte, seulement si le compte a un espace
    (nommé), et plus de « Retour à l'espace perso » au pied de la colonne.
    b) Garder « Retour à l'espace perso » pour tous.
    **Recommandation : a.** Un chargé de support n'a pas d'espace perso ; l'y envoyer le met devant
    « Chercher un bien ».

12. **Les référentiels : `/geo` (quartiers) et `/enums` (valeurs métier).** Le découpage du
    2026-11-23 les range en 13 (plateforme), à côté des tags restés en 11.
    a) Les déplacer en 11, dans une page « Référentiels » avec les tags et les équipements proposés.
    b) Garder le découpage : tags en 11, quartiers et valeurs métier en 13.
    c) Tout ranger en 13, sous Paramètres.
    **Recommandation : a.** Les quatre listes se tiennent du même geste (trier ce que les annonces
    proposent, tenir ce que les agences choisissent) ; les propositions de quartiers sont une file de
    confiance, pas un réglage technique.

### Retenu par le porteur (2026-12-03)

« Je valide tes recommandations » : **toutes les recommandations**, sans retouche.

| Objet | Retenu |
|---|---|
| Maquettes | coque **c** (Lin, deux niveaux) · accueil **a** · alertes **a** · entrée **a** |
| Décisions | 1a · 2a · 3a (avec le filtrage par niveau de c) · 4a · 5a · 6a · 7a · 8a · 9a · 10a · 11a · 12a |

Conséquences sur le découpage des familles suivantes (il remplace celui du 2026-11-23) :

- **09 comptes et agences** : agences (+ fiche), passages en agence, KYC, utilisateurs (+ fiche),
  opérateurs, demandes de droits.
- **10 argent** : paiements, reversements, abonnements (`plans`), crédits (+ détail), mise en avant
  (4 pages) — et **l'audit détaillé de `/reports`** (Rapports, rangé dans la famille Accueil par 5a).
- **11 contenu et confiance** : modération (biens, avis, **et l'onglet Conversations, sans écran
  aujourd'hui** — 6a), biens, **Référentiels** (`tags`, propositions, `/geo`, `/enums` — 12a),
  annonces, modèles de notification.
- **12 Radar** : ses 10 pages, famille à part entière (8a).
- **13 plateforme** : **Santé** à 3 onglets (`system/health`, `system/jobs`, `system/scheduler`),
  Maintenance, **Paramètres** à 3 onglets (`settings`, `feature-flags`, `integrations`), IA,
  journal d'audit (7a).

