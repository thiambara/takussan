# Famille 11 — Console `/super-admin` : contenu et confiance

> Audit du 2026-12-03 sur `docs/audit-console-super-admin` (2006cf23f, arbre de `dev`). Méthode,
> sévérités et limites : [README](README.md). Bureau 1440 × 900, téléphone 390 × 844 tactile, Chrome
> jetable par opérateur (jeton émis par la vraie connexion, langue `fr`), `next dev`.
> Opérateurs : `super@takussan.sn` (`super_admin`), `support@audit.takussan.sn` (`support`),
> `viewer@audit.takussan.sn` (`viewer`). Captures : `scratchpad/audit-console/captures/f11/`
> (non versionnées).

> **Cadre fixé par la famille 08** ([08-console-coque-et-accueil.md](08-console-coque-et-accueil.md),
> « Retenu par le porteur (2026-12-03) ») : coque **c** (Lin, rail de six familles + colonne de la
> famille active, niveau affiché, « Aller à », densité ×0,9, lignes de 40 px). Décisions **6a**
> (onglet « Conversations » dans Modération, au super-admin seul, sans contenu des messages) et
> **12a** (« Référentiels » à quatre onglets dans cette famille), écrites depuis en [ADR-0142](../../adr/0142-la-console-se-range-en-six-familles-et-ne-montre-que-les-gestes-du-niveau.md) (§ 5 : l’onglet « Conversations »). Le téléphone n'est **conçu** que
> pour la modération ; ailleurs, « lisible » suffit. Les constats de la coque (bouton flottant
> « Messagerie », colonne de 33 entrées, `<title>` génériques côté coque) ne sont **pas recomptés**
> ici.

**Qui vient ici, et pour quoi.** La famille « Confiance » est celle où la plateforme se porte garante
de ce qu'elle publie : des annonces vraies, des avis honnêtes, des fils sans harcèlement, des listes
de référence propres, et ce qu'elle dit elle-même aux utilisateurs (bandeaux, notifications).

- **`super_admin`** (Mariama Diallo, le porteur et un associé) : chaque jour, il **tranche** la file de
  modération (biens à valider, annonces signalées, doublons, avis), y compris **le soir au
  téléphone** quand la file grossit ou qu'un signalement de harcèlement arrive. Chaque semaine, il
  approuve les quartiers et équipements que les agences ont saisis hors des listes. Quelques fois
  par mois, il publie un bandeau (« maintenance jeudi soir », « nouveau : paiement Wave ») et corrige
  un modèle de notification. Rarement, il retire un bien du catalogue à la demande d'une agence ou
  d'une autorité.
- **`support`** (Pape Ndiaye) : **lit** la file de modération (ADR-0047 § 1 : `platform.moderation.view`)
  pour répondre à une agence (« pourquoi mon annonce n'est pas en ligne ? ») ou à un locataire
  (« j'ai signalé cette annonce »). Il ne décide pas. Aucune autre page de la famille ne lui est
  ouverte.
- **`viewer`** : aucune page de la famille ne lui est ouverte (aucune entrée de colonne).

**La mesure de succès de la famille** : (1) un modérateur tranche un élément **en voyant ce qu'il
juge** (le texte de l'avis, l'annonce, le doublon et son original), en moins d'une minute et sans
quitter la file ; (2) **une décision = un objet** (on ne tranche pas quatre fois le même bien) ;
(3) le `support` lit la file sans qu'on lui tende un bouton qu'il ne peut pas suivre ; (4) aucun
signalement ne part dans le vide ; (5) ce que la plateforme publie (bandeau, notification,
libellé) se voit **avant** d'être publié.

**Limites de l'environnement relevées**

- **Machine chargée** (`load average` de 22 à 47 sur 8 cœurs pendant les captures, d'autres agents
  d'audit en parallèle). À 4 s d'attente, la plupart des pages n'étaient que squelettes ; elles ont
  été recapturées à 12-20 s (`captures/f11/lent/`). **Aucune lenteur n'est comptée.**
- **Files vides dans la base** : 0 équipement proposé, 0 quartier proposé, 0 signalement de
  conversation (`ConversationReport::count()` = 0), 0 annonce, 0 signalement d'annonce non traité.
  Les lignes de ces files sont décrites **à la lecture du code** (`FileDePropositions.tsx`,
  `ConversationReportResource.php`, `announcements.tsx`). Aucun objet de test n'a été créé : aucun
  constat ne l'exigeait.
- **Lecture seule** : le panneau de décision a été ouvert (« Traiter » ne fait que sélectionner), sans
  prise en charge ni décision ; aucun bien publié, dépublié ou archivé ; aucun modèle enregistré ;
  aucune annonce publiée.
- **Données de démo** (signalées une fois, jamais comptées) : 2 023 éléments en file, dont
  **1 907 soupçons de doublon pour 406 biens** (relevé `DuplicateSuspicion::whereNull('resolved_at')`),
  112 avis, 4 biens à valider ; des biens nommés « Property Test Filter - ItKFnkTc » ou « Property
  En Maintenance Longue ». Le **volume** n'est pas un constat ; la **structure** qui le multiplie en
  est un (§ 1).
- **Outils de `next dev`** (rond « N », pastille « 1 Issue ») : non comptés, sauf l'erreur console
  qu'ils signalent sur `/templates` (§ 6), qui vient du code.

## Pages

1. [Modération : `/super-admin/moderation`](#1-modération--super-adminmoderation) — et l'onglet
   « Conversations » à créer
2. [Biens : `/super-admin/properties`](#2-biens--super-adminproperties)
3. [Référentiels — équipements et tags : `/super-admin/tags`](#3-référentiels--équipements-et-tags--super-admintags)
4. [Référentiels — propositions et quartiers : `/tags/proposals`, `/geo`](#4-référentiels--propositions-et-quartiers--super-admintagsproposals-super-admingeo)
5. [Référentiels — valeurs métier : `/super-admin/enums`](#5-référentiels--valeurs-métier--super-adminenums)
6. [Modèles de notification : `/super-admin/templates`](#6-modèles-de-notification--super-admintemplates)
7. [Annonces : `/super-admin/announcements`](#7-annonces--super-adminannouncements)

Puis [Navigation de la famille](#navigation-de-la-famille), [Transversal](#transversal),
[Synthèse](#synthèse) et [Décisions qui reviennent au porteur](#décisions-qui-reviennent-au-porteur).

---

## 1. Modération — `/super-admin/moderation`

Code : `app/(super-admin)/super-admin/moderation/page.tsx` (141 lignes),
`components/admin/super/moderation.tsx` (779 : `ModerationFilters`, `ModerationQueueTable`,
`ModerationDecisionPanel`, `ModerationBatchBar`, `ModerationStats`), `lib/moderation-reasons.ts` ;
API `routes/api/admin.php:219-234`, `ModerationQueueController`, `Admin/UnifiedModerationService.php`
(union des quatre sources), `Property/PropertyModerationService.php` (verrou plateforme). Décisions :
[ADR-0043](../../adr/0043-avis-cible-eligibilite-moderation-et-verrou-plateforme.md) (qui modère quoi,
verrou, prise en charge, « aucune décision ne se joue deux fois »), ADR-0047 (le `support` lit),
TCK-597, TCK-363, TCK-2165.

**Rôle business.** C'est la page qui protège la marque : une fausse annonce en ligne, un doublon qui
pollue la recherche, un avis diffamatoire publié ou un 1★ honnête masqué, c'est une agence qui part
ou un locataire qui ne revient pas. Chaque élément qui attend est un bien qu'une agence **ne peut pas
publier** (biens à valider) : la file coûte de l'argent aux agences payantes.

**Fonctions existantes : à garder**

- *En-tête* : « Modération », « File plateforme cross-tenant pour les biens et avis en attente ou
  signalés. »
- *Compteurs* (`ModerationStats`) : Total, Biens, Avis, calculés par l'API sur la file **filtrée**
  (`meta.counts`, TCK-2165) ; trois tuiles sur une rangée même au téléphone.
- *Avertissement de retard* : « 20 items de cette page attendent depuis plus de 7 jours. » (pris sur
  la page affichée).
- *Filtres* (tous dans l'URL, partageables) : type en boutons bascule (Tous · Biens · Avis) ;
  **Statut** (Tous statuts · En attente · Signalés) ; **Agence** (`AgencyCombobox`, recherche au
  serveur, TCK-363) ; **Ancienneté** (Plus récents · Plus anciens) ; compte « 2 023 résultats » ;
  « Réinitialiser » (actif dès qu'un filtre ou une page intérieure est posé).
- *Table* (`DataTable`, légende « File de modération cross-tenant ») : case à cocher (et « tout
  cocher » de la page) ; **Sujet** (titre en lien + sous-ligne : référence du bien ou bien noté) ;
  **Type** (source : « Bien à valider », « Signalement d'annonce », « Doublon soupçonné », « Avis » ;
  état « En attente » / « Signalé » ; drapeau « Avis suspect » ✦) ; **Agence** ; **Rapporteur**
  (nom ou `#id`, e-mail, « Anonyme ») ; **Raison** (deux lignes) ; **Prise en charge** (« Pris par
  Awa · 14:02 » / « Libre ») ; **Âge** (calculé par le serveur, `age_minutes`) ; bouton
  **« Traiter »**. Pagination de 20.
- *Panneau de décision* (360 px à droite dès `xl`, sous la table avant) : surtitre « Décision ·
  source », titre, « Dans la file depuis 18 jours », pastille d'état ; la raison en encadré ;
  « Avis suspect : rafale d'avis, compte récent ou adresse partagée… Ce n'est qu'un indice. » ;
  **bloc doublon** (« Même photo qu'une autre annonce (écart 3) » ou « Même adresse, surface et prix
  qu'une autre annonce », puis « Annonce d'origine : « … » (agence) ») ; **prise en charge**
  (« Prendre en charge » / « Rendre », « Vous l'avez pris en charge », « Pris par … » — l'API refuse
  la décision à un second modérateur tant que la prise court, ADR-0043 § 7) ; **Motif** (liste
  codée, `common.moderationReasons`) et **précision** (obligatoire pour « Autre motif », 1 000
  caractères) ; **décisions propres à la source** (bien : Approuver · Refuser ; signalement :
  Masquer l'annonce · Supprimer l'annonce · Classer le signalement ; doublon : Masquer l'annonce ·
  Classer : pas un doublon ; avis : Approuver l'avis · Masquer l'avis · Supprimer l'avis) ; rappel
  du **verrou** (« Masquer l'annonce la retire du site et la verrouille : l'agence ne peut plus la
  remettre en ligne, seule la plateforme le peut. ») ; erreur de l'API sous les champs.
- *Traitement en lot* (`ModerationBatchBar`, TCK-597) : « 3 éléments sélectionnés », « Tout
  désélectionner », **seules les décisions communes** à tous les cochés, motif commun, « Appliquer à
  3 éléments » (50 au plus), résultat par élément (« 2 traités, 1 en échec » : déjà tranché, pris en
  charge par un autre, décision concurrente).
- *États* : squelette (6 lignes) ; erreur ; vide « Aucun item de modération · Rien ne correspond aux
  filtres courants — la file est à jour. ».
- *Pastille de la colonne* « 99+ » et file de l'accueil, invalidées par chaque décision.

**Ce que voit chaque niveau**

| Niveau | Entrée | Ce qu'il voit | Ce qu'il peut faire |
|---|---|---|---|
| `super_admin` | colonne | tout | tout |
| `support` | colonne (`platform.moderation.view`) | la file, **et le panneau de décision complet** (`support-panneau/`) | lire ; **toute prise en charge, toute décision et tout lot sont refusés par l'API** (routes `claim`, `decide`, `decide-batch` sans geste, `admin.php:224-234`) |
| `viewer` | aucune (URL seule) | titre, tuiles **« 0 · 0 · 0 »**, filtres, puis « Votre niveau d'opérateur ne permet pas ce geste. » en rouge (`viewer/moderation-viewer-bureau.png`) | rien |

**Ce qui marche**

- **Le verrou plateforme est dit au moment de masquer**, et les décisions changent avec la source :
  on ne propose pas « Approuver » sur un doublon.
- **La prise en charge** évite que deux modérateurs tranchent le même élément ; elle est visible
  dans la table.
- **Le lot ne propose que les décisions communes** et rend un résultat par élément : rien d'appliqué
  en silence.
- **L'âge vient du serveur** et les filtres vivent dans l'URL.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | panneau, avis | **On tranche un avis sans le lire.** Pour un avis, la colonne « Raison » et l'encadré du panneau affichent le **titre** de l'avis s'il est en attente (`COALESCE(r.title, 'Avis en attente de validation') as reason`, `UnifiedModerationService.php:408`), ou le **motif du dernier signalement** s'il est signalé (`reasonFor()`, `:553-563`) ; dans les deux cas, le **texte** (`comment`) et la **note** ne sont ni rendus par l'API ni affichés. Relevé : l'avis 83 a pour titre « Moyen », note 3, et la file affiche « Raison : Moyen » (`lent/moderation-super-bureau.png`). Le lien du sujet renvoie **à la file elle-même** (`href` = `/super-admin/moderation?filter[type]=review`, `:490`) : il n'existe aucun chemin vers l'avis ni vers ce qu'il note. « Approuver l'avis » ou « Supprimer l'avis » se décide à l'aveugle — sur des avis qui font la moyenne publique d'une agence (ADR-0043 § 6). |
| P1 | panneau, biens | **On valide ou on masque un bien sans le voir.** Le panneau d'un « Bien à valider », d'un « Signalement » ou d'un « Doublon » ne montre ni photo, ni prix, ni description, ni adresse. Le titre mène au **catalogue filtré** sur la référence (`/super-admin/properties?filter[search]=PR-…`), qui ne montre pas plus ; pour voir l'annonce, il faut ouvrir « Ouvrir dans le back-office » (une autre surface, § 2). Pour un doublon, l'**original** est nommé (« Annonce d'origine : « … » ») mais **ni lien ni photo** : on ne peut pas comparer les deux photos que le signal dit identiques. |
| P1 | table, doublons | **Une ligne par soupçon, pas par bien : le même bien se tranche plusieurs fois.** La file aligne **une ligne par `DuplicateSuspicion`** ; « Property En Maintenance Longue » (PR-EC-AILU9O) y figure **quatre fois d'affilée**, même agence, même raison (`lent/moderation-super-bureau.png`). `resolveDuplicate` (`PropertyModerationService.php:228-250`) ne ferme que le soupçon décidé : masquer le bien laisse ses trois frères dans la file, qu'il faudra « classer » un à un. Dans la base, 1 907 soupçons portent sur 406 biens (4,7 lignes par bien ; volume de démo, structure du produit). C'est l'inverse de la mesure de succès (2). |
| P1 | `support` | **Le panneau tend au `support` des gestes qu'il ne peut pas faire.** La page ne lit aucun geste (`moderation/page.tsx`, ni `usePlatformAbilities`) : « Prendre en charge », le motif, les quatre décisions et le traitement en lot s'affichent ; l'API les refuse tous (routes sans geste, donc `super_admin` seul). Relevé : pour le `support`, « Prendre en charge » et **« Approuver l’avis » sont actifs** (approuver ne demande pas de motif) ; « Masquer » et « Supprimer » attendent un motif (`support-panneau/moderation-support-bureau.png`). Un clic, et il découvre sa limite par une erreur. |
| P2 | colonnes | **« Rapporteur » ne désigne pas le rapporteur.** Pour un avis (en attente **ou signalé**), la colonne montre l'**auteur de l'avis** (`r.author_id as reporter_id`, `UnifiedModerationService.php:407`), **avec son e-mail** : « Khady Ba · khady-ba-0o25@example.com ». Un avis signalé par une agence est donc présenté comme « rapporté » par celui qui l'a écrit, et le vrai signalant n'apparaît nulle part (il est dans `metadata.reports`). Pour un doublon détecté par la machine, la colonne dit « **Anonyme** » : personne n'a signalé, c'est la détection. |
| P2 | colonnes | **La « Raison » est un code ou un texte de l'API.** Doublon : « **photo** » (le code du signal, `ds.signal as reason`, `:384`) ; bien à valider : « Bien en attente de validation » (texte français écrit par l’API, `:349`) ; avis : son titre. Principe n° 5 du dépôt (le front possède le texte affiché). |
| P2 | bureau | **À 1440, la table déborde sous le panneau** : la colonne « Âge » est coupée et « Traiter », le seul geste de la ligne, est **hors de la vue** (`lent/moderation-super-bureau.png` ; mesuré : table de 912 px dans un conteneur défilant de 792 px, « Traiter » à x = 1 098 quand le conteneur s’arrête vers 1 044 : il faut faire défiler la table de côté pour atteindre le bouton, `super-mesure2/`). La grille donne 360 px au panneau **vide** (« Sélectionnez une ligne… ») avant toute sélection, et neuf colonnes au reste. |
| P2 | file | **L'urgence ne se lit pas.** Le tri par défaut est « Plus récents » : le plus ancien attend en page 102. L'avertissement « 20 items de cette page attendent depuis plus de 7 jours » compte **la page**, pas la file (il le dit, mais ne dit pas combien en tout). Aucun tri « signalés d'abord » ou « avis suspects d'abord » ; aucun regroupement par agence alors que la cause est souvent une agence (un import qui crée des doublons). |
| P2 | `viewer` | **Ouverte par URL, la page affiche « Total 0 · Biens 0 · Avis 0 »** puis le refus en rouge (`viewer/moderation-viewer-bureau.png`) : des zéros qui disent « la file est vide » au-dessus d'un refus. |
| P2 | téléphone | **Le geste urgent n'est pas conçu pour le téléphone** (décision 2 du porteur). La première ligne arrive à ~760 px (3 tuiles, l'avertissement et 4 filtres empilés) ; la table montre « Sujet » et « Type », « Traiter » est hors champ à droite ; le panneau se place **sous les 20 lignes** (grille à une colonne sous `xl`, `moderation/page.tsx:112` ; `lent/moderation-super-tel.png`, `support-panneau/moderation-support-tel.png` : après « Traiter », l’écran ne bouge pas). Trancher un avis le soir demande de défiler la page entière deux fois. |
| P2 | lot | **Le lot ne connaît que la page** : « tout cocher » coche 20 lignes, le plafond est de 50 ; nettoyer 4 doublons d'un même bien suppose de les trouver à la main. |
| P3 | libellés | « File plateforme **cross-tenant** », « **items** », légende « File de modération cross-tenant » ; « En attente » / « Signalé » sans dire **qui** attend quoi (une décision de la plateforme). `<title>` générique « Takussan — Immobilier au Sénégal ». |

**Les signalements de conversation : l'onglet à concevoir (décision 6a de la famille 08)**

*Ce qui existe* : `GET /api/admin/conversation-reports` (`admin.php:211`,
`Admin/ConversationReportController.php`), **`super_admin` seul** (aucun geste déclaré), paginé par
25, du plus récent au plus ancien. Chaque ligne rend (`ConversationReportResource.php`) :
`id`, `conversation_id`, **`reason`** (code : `spam`, `harassment`, `fraud`, `inappropriate`,
`other` — `ReportConversationRequest::REASONS`), **`comment`** (texte libre du signalant, 500
caractères au plus, facultatif), **`reporter`** (`id`, nom sans coordonnées), **`conversation`**
(`id`, `type` : direct, groupe…), `created_at`. **Jamais le contenu des messages** (ADR-0114 § 2).
Un signalement par auteur et par fil ; il ne gèle rien et ne prévient personne. **Aucun écran** ne
le lit : le signalant croit avoir été entendu (constat P1 de l'architecture, famille 08, non
recompté).

*Ce que l'API ne rend pas, et que l'écran demande* (ticket API à part) :

1. un **état** (à traiter · classé · suivi d'une mesure) et une route de **décision** motivée
   (« Classer », « Avertir », « Restreindre le compte » renvoyant à la fiche utilisateur de la
   famille 09) — aujourd'hui, un signalement ne sort jamais de la liste ;
2. le **regroupement par fil** (« 3 signalements sur ce fil ») et le compte par fil ;
3. les **participants** du fil (noms et rôles, sans coordonnées) et l'**agence** du fil, le **bien**
   ou le **bail** qui l'ont ouvert — sans eux, « conversation #4812 » ne permet aucune décision ;
4. la **personne visée** quand le fil est direct (l'autre participant) et ses signalements passés ;
5. un filtre par motif et un compte pour la pastille et l'accueil.

*Ce que l'onglet montre* (proposition) : une table « Signalé · Motif · Commentaire du signalant ·
Fil (type, agence, bien) · Participants · Âge · État », un panneau « Ce que dit le signalant · Qui
est dans le fil · Ce qui a déjà été signalé » et les décisions ; un encadré permanent : « Le contenu
des messages n'est pas consultable depuis la console. » Le `support` ne voit pas l'onglet (route
`super_admin` seul) : pour lui, la Modération a **deux** onglets.

**Proposition — bureau**

1. **Trois onglets à compte** : « Biens 410 · Avis 112 · Conversations 0 » (décision 6a), chacun avec
   ses filtres propres ; « Biens » réunit bien à valider, signalement d'annonce et doublon,
   **groupés par bien** (« 4 soupçons de doublon »).
2. **Liste à gauche, dossier à droite** : la table perd « Prise en charge » et « Rapporteur » au
   profit d'une ligne de 40 px (sujet, source, agence, âge, pastille « pris par Awa ») ; le panneau
   devient un **dossier** de 480 px qui montre **l'objet jugé** : pour un bien, photos, prix,
   adresse, extrait de description, lien « Voir l'annonce telle qu'elle serait publiée » ; pour un
   doublon, **les deux annonces côte à côte**, photos et champs qui correspondent surlignés ; pour
   un avis, **la note, le titre, le texte**, la cible, l'auteur (sans e-mail), la preuve
   d'éligibilité (ADR-0043 § 3) et les signalements reçus (qui, quand, pourquoi).
3. **Ordre par défaut « le plus ancien d'abord »** et un tri « Signalés d'abord » ; l'avertissement
   compte la file (« 14 éléments attendent depuis plus de 7 jours »).
4. **Clavier** : ↑/↓ pour changer d'élément, `A` approuver, `M` masquer, `C` classer, le motif
   reste choisi d'un élément à l'autre.
5. **Le `support`** voit le même dossier, **sans** prise en charge ni décision, avec une ligne
   « Lecture seule — les décisions reviennent aux super-administrateurs. » et « Copier le lien » pour
   répondre à l'agence.

**Proposition — téléphone** *(geste urgent : onglet « Modération » de la barre du `super_admin` et du
`support`)*

```
┌──────────────────────────────────┐
│ Modération              🔍  ⋯    │
│ [Biens 410] [Avis 112] [Conv. 2] │  onglets à compte, défilent
├──────────────────────────────────┤
│ ⚠ 14 attendent depuis + de 7 j   │
│ ┌──────────────────────────────┐ │
│ │ Avis 2★ · « Agence injoignable »│  carte de 88 px : objet, source,
│ │ Keur Immo Mbour · il y a 9 j  │ │  agence, âge ; tap → dossier plein écran
│ └──────────────────────────────┘ │
│ ┌──────────────────────────────┐ │
│ │ Doublon ×4 · Villa Almadies   │ │
│ │ Dakar Immo · il y a 6 j       │ │
│ └──────────────────────────────┘ │
├──────────────────────────────────┤
│ Accueil Modération KYC Santé Menu│
└──────────────────────────────────┘
Dossier : objet (photos / texte de l'avis), motif, et une barre d'action collée en bas
[Masquer] [Classer] [Approuver] — 48 px, le motif en feuille du bas.
```

**Approches de maquette** *(bureau 1440 et téléphone 390 pour A et B ; chaque approche montrée pour
`super_admin` et `support`)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Liste + dossier** *(recommandée)* | 3 onglets à compte ; liste compacte (40 px) à gauche, groupée par objet ; dossier de 480 px qui montre l'objet jugé (bien, doublon côte à côte, avis lisible) et les décisions ; clavier | Une décision par objet, l'objet sous les yeux ; la liste reste visible ; le téléphone reprend le dossier en plein écran | Demande à l'API l'objet jugé (texte et note de l'avis, photos du bien et de l'original) et le regroupement par bien |
| **B — Une carte à la fois (« boîte de tri »)** | Un élément plein écran : objet, contexte, trois grosses décisions, « Suivant » ; la liste en tiroir | Le plus rapide pour vider une file homogène ; idéal au téléphone | On perd la vue d'ensemble (âge, agence, prise en charge) ; mauvais pour lire la file en `support` |
| **C — Table enrichie (correctif)** | La table actuelle, groupée par bien, colonnes renommées (« Auteur », « Signalé par »), texte de l'avis dépliable dans la ligne, panneau gardé | Le moins de changement | La table déborde déjà ; l'objet reste hors de vue ; rien pour le téléphone |
| **D — Files par source** | Quatre files séparées (Biens à valider · Signalements · Doublons · Avis · Conversations) dans la colonne | Chaque file a son geste | Cinq entrées au lieu d'une ; contraire à la décision 6a (3 onglets) |

**Recommandation : A**, avec B comme mode « une à la fois » de l'onglet au téléphone (décision 1).
États à montrer : chargement, file vide (« Rien à trancher. La dernière décision : Mariama Diallo, il
y a 12 min »), erreur, élément pris par un autre, `support` (lecture seule), onglet Conversations vide
et rempli.

**Ambition**

- **La file qui se vide d'elle-même** : un bien masqué ferme ses soupçons de doublon ; un avis
  approuvé ferme ses signalements ; une agence qui importe 40 doublons d'un coup apparaît comme
  **un** dossier « Import de Dakar Immo du 12 nov. : 40 doublons » avec une décision commune.
- **Le signalant est tenu au courant** : « Votre signalement a été examiné » (sans dire la mesure),
  pour les annonces comme pour les conversations.

---

## 2. Biens — `/super-admin/properties`

Code : `app/(super-admin)/super-admin/properties/page.tsx` (111),
`components/admin/super/SuperAdminPropertiesFilters.tsx` (172), `SuperAdminPropertiesTable.tsx`
(411) ; relais `app/api/super-admin-properties/[[...path]]/route.ts` vers **`/api/properties`**
(la route partagée de `/app`, pas l'espace `admin`) ; tests `biens-publies.tck-2087.test.tsx`.
Tickets : TCK-132, TCK-363, TCK-952, TCK-2087, TCK-2371, TCK-2534.

**Rôle business.** Le catalogue transverse sert à **retrouver** un bien de n'importe quelle agence
(une plainte, une demande d'une autorité, une vérification) et à **agir** dessus quand l'agence ne le
fait pas : retirer une annonce, archiver un lot laissé à l'abandon. C'est aussi la destination de la
tuile « Biens publiés » de l'accueil.

**Fonctions existantes : à garder**

- *En-tête* : « Biens », « Catalogue cross-tenant — filtrer, trier et agir sur les biens de toutes les
  agences. »
- *Filtres* (dans l'URL) : recherche (titre, référence, description, avec indicateur de chargement) ;
  **Agence** (recherche serveur) ; **Statut** ; **Type** ; **Publication** (« Toute visibilité ») ;
  `filter[public]=1` posé par la tuile « Biens publiés » (TCK-2087) ; « 572 résultats » ;
  « Réinitialiser ».
- *Table* (`lent/properties-super-bureau.png`) : case et « Tout sélectionner » ; **Bien** (titre +
  référence) ; **Agence** ; **Ville** ; **Type** (libellé du front : « Appartement ») ; **Prix**
  (« 1 722 579 F CFA /mois », triable) ; **Statut** (pastille « Disponible », « Vendu ») ;
  **Publication** (date, triable) ; **Mis à jour** (triable, tri par défaut) ; menu « … ».
- *Menu de ligne* : « Voir détail public » (`/properties/<slug>`) ; « Ouvrir dans le back-office »
  (`/app/properties/<id>`) ; « Publier » (si non public, **sans confirmation**) ou « Dépublier » ;
  « Archiver » ; « Supprimer » (rouge).
- *Lot* : « 3 biens sélectionnés. » · Dépublier · Archiver ; dialogues de confirmation (« Dépublier
  3 biens · Les biens dépubliés repassent en brouillon et ne sont plus visibles publiquement. »,
  « Archiver… Cette action est auditée. », « Supprimer… Cette action est irréversible. ») ; refus
  par bien dits sous la table (TCK-2371 : une requête par bien, les biens déjà traités le restent).
- « 572 biens au total · agences confondues. » ; pagination de 20.
- *États* : squelette ; erreur ; vide « Aucun bien à afficher · Aucun bien ne correspond aux filtres
  courants. Élargissez la recherche. »

**Ce que voit chaque niveau**

| Niveau | Entrée | Ce qu'il voit |
|---|---|---|
| `super_admin` | colonne | tout |
| `support` | aucune (URL, ou tuiles « Biens publiés » / « En modération » de l’accueil, famille 08) | la même fausse réponse : « Aucun bien à afficher » (`support/properties-support-bureau.png`) |
| `viewer` | aucune (même tuiles) | « **Aucun bien à afficher** · Aucun bien ne correspond aux filtres courants. Élargissez la recherche. » (`viewer/properties-viewer-bureau.png`) |

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `viewer`, `support` | **La page dit « aucun bien » à qui n'a pas le droit de les voir.** Le relais lit `/api/properties`, la route **de l'espace agence** (seul le `super_admin` y voit toutes les agences, `Gate::before`) : relevé avec le jeton du `viewer`, `GET /api/properties` répond **200, `meta.total` = 0**, et la page conclut « Aucun bien ne correspond aux filtres courants » (`viewer/properties-viewer-bureau.png`, même chose pour le `support`). Ce n'est ni un refus ni une panne : c'est une **fausse réponse** (572 biens existent), atteinte depuis la tuile « Biens publiés » de l'accueil (famille 08). |
| P1 | actions | **Deux leviers pour retirer une annonce, qui ne font pas la même chose, sans le dire.** « Dépublier » du catalogue appelle `POST /properties/{id}/unpublish` : **ni verrou plateforme, ni motif** (`PropertyController.php:457-468` : l'autorisation `publish`, puis les attributs de dépublication, rien d'autre) ; l'agence peut remettre l'annonce en ligne la minute suivante. « Masquer l'annonce » de la modération pose le verrou, exige un motif et prévient l'agence (ADR-0043 § 4). Un super-admin qui « retire » une fausse annonce depuis le catalogue croit l'avoir retirée. « Archiver » envoie un motif possible à l'API (`archiveProperties(ids, reason)`) que l'écran ne demande jamais ; « Supprimer » n'en demande pas non plus. |
| P2 | table | **Le catalogue ne dit rien de la confiance.** Le **verrou plateforme** (`platform_hold_at`) n'est pas dans `ADMIN_PROPERTY_FIELDS` ni affiché nulle part dans le front : on ne sait pas qu'un bien est verrouillé, et « Publier » sur un bien verrouillé rendra l'erreur `moderation.platform_hold`. Aucune colonne ni filtre pour « en modération », « signalé », « doublon soupçonné », « masqué par la plateforme ». Depuis la modération, le sujet d'un bien mène ici… pour n'y rien voir de plus. |
| P2 | menu de ligne | **« Ouvrir dans le back-office » fait sortir de la console** vers `/app/properties/<id>`, l'espace **agence** de l'opérateur, sans prévenir (même défaut que les sorties de la coque, famille 08 § 1). « Publier » part **sans confirmation** alors que « Dépublier » en a une. |
| P2 | lot | La **sélection se perd** au changement de page ; aucun « sélectionner les 572 » ; le lot n'a ni « Publier » ni motif. |
| P3 | libellés | « cross-tenant », « back-office », « Voir détail public » ; `<title>` générique ; le docblock de `page.tsx` dit encore « gates access by role… can assume `super_admin` » (faux depuis ADR-0047). |

**Téléphone** (lisible suffit) : cinq filtres empilés (~500 px) avant la table, qui montre « Bien » et
le début d'« Agence », le reste hors champ à droite (`lent/properties-super-tel.png`). Lisible pour
retrouver un bien par sa référence ; pas de constat.

**Proposition — bureau**

- **Lire par l'espace de la console** (`/api/admin/properties` ou geste explicite) : un niveau sans
  droit voit l'état « réservé » de la coque, jamais une liste vide.
- **Colonnes de confiance** : « Confiance » (pastilles « Verrou plateforme », « 2 signalements »,
  « Doublon soupçonné », « À valider »), filtre du même nom ; un clic mène au **dossier** de
  modération (§ 1).
- **Un seul verbe pour retirer** : « Retirer du site… » ouvre le dialogue de la modération (motif
  codé, verrou expliqué, l'agence prévenue). « Dépublier » sans verrou disparaît de la console (c'est
  un geste de l'agence).
- **Fiche latérale** au clic sur la ligne : photos, prix, agence, publié depuis, historique
  (publications, masquages, signalements), « Voir sur le site » (nouvel onglet), sans sortir vers
  `/app`.

**Approches de maquette** *(bureau 1440 ; téléphone : lisible, non conçu)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Catalogue + fiche latérale, confiance en colonne** *(recommandée)* | Table de 40 px avec colonne « Confiance », filtre « Confiance », fiche de 420 px à droite, « Retirer du site… » unique | On retrouve, on voit, on agit sans sortir ; même dialogue que la modération | Demande `platform_hold_at` et les comptes de signalements à l'API |
| **B — Catalogue en lecture, actions dans la modération** | La table sans menu d'actions ; « Envoyer en modération » seulement | Un seul endroit où l'on retire une annonce | Un retrait urgent (autorité) passe par une file |
| **C — Correctif minimal** | Table actuelle, « Dépublier » remplacé par « Masquer (verrou) » avec motif ; colonne « Verrou » | Petit | Ne règle pas « voir le bien » ni le refus du `viewer` |

**Recommandation : A** (décision 3).

---

## 3. Référentiels — équipements et tags — `/super-admin/tags`

Code : `app/(super-admin)/super-admin/tags/page.tsx` (28, composant serveur),
`components/admin-tags/TagsManager.tsx` (525), `app/actions/console.ts:79-140` (actions serveur) ;
API **`routes/api/tags.php`** (`/api/tags`, hors du préfixe `admin` : lecture à tout compte connecté,
écriture `abort_unless(isSuperAdmin())`, `TagController.php:150`). Tickets : TCK-066, TCK-1725,
TCK-1749. Décision 12a : cette page devient l'onglet « Équipements et tags » de **Référentiels**.

**Rôle business.** Les équipements (« Climatisation », « Groupe électrogène », « Citerne d'eau »)
sont des **filtres de la recherche publique** (`/api/public/amenities`) : un doublon (« Clim » et
« Climatisation ») coupe en deux les résultats d'un locataire. Les étiquettes CRM qualifient les
clients des agences.

**Fonctions existantes : à garder**

- *En-tête* : « Tags & amenités », « Référentiel global utilisé par toutes les agences pour qualifier
  biens et clients. » ; erreur de chargement « Impossible de charger les tags : … ».
- *Filtre par type* en pastilles (Tous · Commodités · Étiquettes · CRM : `tagTypeValues` de
  `lib/enums/tag.ts` ; « Caractéristiques » n'est plus qu'une clé du dictionnaire et un reste du
  docblock), **recherche** côté client sur la liste entière (TCK-1749), « Nouveau tag ».
- *Table* : Nom · Slug (chasse fixe) · Type · Couleur · Actions (crayon, corbeille) ; le crayon ouvre
  le **renommage en ligne du nom seul** (`updateConsoleTagAction(tag.id, { name })`,
  `TagsManager.tsx:113`) : type, icône, couleur et description ne se modifient plus après la
  création ; erreur par ligne.
- *Dialogue « Nouveau tag »* : Libellé (« ex : Piscine »), Type, **Icône** (liste, « Aucune (celle du
  slug) », TCK-1725), Couleur (hex), description ; « Le slug est généré automatiquement… et ne pourra
  plus être modifié. » ; « Créer le tag ».
- *Suppression* refusée en 409 si le tag sert : « Ce tag est utilisé par un ou plusieurs biens.
  Envisagez de le renommer ou de le retirer des biens concernés avant suppression. »
- La modification d'un type ou d'un statut **réindexe** les biens concernés (TCK-1098).

**Ce que voit chaque niveau** : `super_admin` tout ; **`viewer` et `support` voient la page entière**,
liste comprise, avec « Nouveau tag », les crayons et les corbeilles
(`viewer/tags-viewer-bureau.png`) : la lecture passe par `/api/tags`, ouverte à tout compte ;
l'écriture sera refusée (403).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | `viewer`, `support` | **Une page d'écriture complète tendue à qui ne peut rien écrire** : « Nouveau tag », renommer, supprimer, sans aucune mention de niveau ; la page n'a pas d'entrée de colonne pour eux mais s'ouvre par URL ou « Aller à ». |
| P2 | table | **On ne voit pas combien de biens utilisent un équipement** avant de le renommer ou de le supprimer, alors que l'API le rend (`properties_count`). La suppression se découvre refusée **après** le clic. Pas de fusion (« Clim » → « Climatisation ») ici : elle n'existe que pour les **propositions** (§ 4), pas pour deux tags approuvés. |
| P2 | contenu | **Les étiquettes CRM des agences sont mêlées au catalogue des équipements.** « Étranger » (CRM) s'intercale entre « Dépendance » et « Fibre optique » (`tags-super-bureau.png`) : une étiquette de **client** sous un titre « amenités ». Les deux listes n'ont ni le même public (les agences / la recherche publique) ni le même geste. |
| P3 | libellés | « Tags & amenités » (anglicisme et faute), « Slug » affiché à l'opérateur, « Couleur (hex) », icône « celle du slug ». Le nom de l'entrée (« Tags ») ≠ le titre. |
| P3 | téléphone | Lisible ; « Type », « Couleur » et les actions sont hors champ à droite (`tags-super-tel.png`). Suffisant hors geste urgent. |

---

## 4. Référentiels — propositions et quartiers — `/super-admin/tags/proposals`, `/super-admin/geo`

Code : `tags/proposals/page.tsx` (6), `geo/page.tsx` (26, deux onglets),
`components/admin/super/FileDePropositions.tsx` (215, commun aux deux files),
`PhotosDeQuartiers.tsx` (348), éditeur des **textes de lieu** (`superAdmin.textesDeLieu`, ADR-0141) ;
API `routes/api/tags.php:17-23` et `routes/api/geo.php:39-53` (préfixes `admin/tags`, `admin/geo`,
middleware `super-admin`, sans geste → `super_admin` seul), `routes/api/admin-places.php` (textes).
Décisions : [ADR-0062](../../adr/0062-referentiel-geographique-region-ville-quartier.md) § 7 (ce qui
est saisi hors liste devient une proposition), [ADR-0109](../../adr/0109-la-photo-d-un-quartier.md)
(photo de quartier), ADR-0141 (textes de lieu).

**Rôle business.** Quand une agence saisit « Sacré-Cœur 3 » ou « Vue sur mer » hors des listes,
l'annonce part quand même, et le mot attend ici. Une proposition approuvée devient un **filtre de la
recherche** et une **page de lieu** (`/places/<ville>/<quartier>`) ; une proposition refusée ou
oubliée laisse l'annonce hors des filtres. Les photos et les textes de quartier sont la vitrine du
référencement (chantier SEO, ADR-0141).

**Fonctions existantes : à garder**

- *File de propositions* (identique pour équipements et quartiers) : titre (« Équipements proposés »
  / « Quartiers proposés ») et consigne (« Approuvez, renommez, fusionnez ou refusez. ») ; message
  « Décision enregistrée. » / « La décision n'a pas pu être enregistrée. » ; par proposition : nom,
  **lieu** (ville, pour un quartier), « Proposé par Awa Ndiaye » / « Auteur inconnu », « 3 annonces »,
  « **Proche de : Sacré-Cœur, Sacré-Cœur 2** » ; **Approuver** ; **Renommer** (champ, 100 ou 120
  caractères, « Valider » / « Annuler ») ; **Fusionner** dans une entrée **approuvée** (liste
  cherchable, « Aucun résultat dans la liste des approuvés ») ; **Refuser** ; pagination de 20 ;
  états squelette, erreur avec « Réessayer », vide « Aucune proposition en attente · Les propositions
  apparaîtront ici dès qu'une annonce en contiendra. »
- *Onglet « Quartiers approuvés »* (`super-geo/geo-super-bureau.png`) : « Photos des quartiers · Les
  quartiers approuvés, les plus fournis en annonces d'abord. Leur photo s'affiche sur les tuiles de
  l'accueil, sans crédit. » ; filtre **Ville** et **recherche** (« Ex. : Almadies ») ; par quartier :
  ville, « 12 adresses », état de la photo (« Sans photo », « Photo envoyée », « Photo de Wikimedia
  Commons ») ; **Envoyer une photo** (JPEG, PNG, WebP, 10 Mo) ; **Propositions Wikimedia** (photos
  libres de crédit, import en un clic, états « indisponible », « aucune ») ; **Chercher sur
  Unsplash** (nouvel onglet) ; **Textes** (éditeur FR/EN : signature, chapeau, corps en Markdown
  restreint, aperçu, « Rédiger un brouillon » par l'IA, « Enregistrer le brouillon », « Publier »,
  « Dépublier ») ; **Retirer** la photo avec confirmation ; messages d'erreur précis (format, poids,
  quartier plus approuvé, crédit exigé, source disparue).
- 362 quartiers approuvés dans la base (jeu de données), 35 équipements.

**Ce que voit chaque niveau** : `super_admin` tout ; `viewer` et `support` (par URL) : le titre, la
consigne « Approuvez, renommez, fusionnez ou refusez. », puis « **Erreur de chargement des
propositions.** Réessayer » (`viewer/tags_proposals-viewer-bureau.png`, `viewer/geo-viewer-bureau.png`).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | colonne, accueil | **Deux files qui ne se signalent nulle part.** Ni « Équipements proposés » ni « Quartiers proposés » n'a de pastille dans la colonne (`SuperAdminSidebar.tsx:155-164`, pas de `badgeKey`) ni de ligne sur l'accueil ; on ne sait qu'une proposition attend qu'en ouvrant la page. Pendant ce temps, l'annonce qui l'a saisie n'apparaît dans aucun filtre. |
| P2 | `viewer`, `support` | **Un refus présenté comme une panne** : « Erreur de chargement des propositions. Réessayer » — « Réessayer » ne réussira jamais. |
| P2 | `/geo` | **Trois métiers sous une entrée nommée « Quartiers proposés »** : la file de propositions, les **photos** des quartiers et l'**éditeur de textes publiés** (contenu SEO signé, ADR-0141) caché derrière un bouton « Textes » sur chaque ligne de l'onglet « Quartiers approuvés ». La page n'a pas de titre propre : son H1 est celui du premier onglet (« Quartiers proposés »), et l'onglet « Quartiers approuvés » porte un second titre « Photos des quartiers ». Rien ne dit, dans la liste, quels quartiers **ont un texte** ou **n'en ont pas**. |
| P2 | proposition | **On décide sans voir l'annonce qui a proposé**, ni sa ville sur une carte (pour un quartier) : « Proposé par … · 3 annonces » sans lien. « Refuser » part sans motif et sans dire ce que devient l'annonce (le mot saisi reste-t-il affiché ?). |
| P3 | navigation | « Équipements proposés » est un **enfant** de « Tags » dans la colonne, « Quartiers proposés » une entrée de premier niveau : deux files identiques rangées différemment. |
| P3 | quartiers approuvés | **Une carte de 160 px et quatre boutons par quartier, dont un primaire** (« Envoyer une photo » en terracotta), répétés sur 362 quartiers (`super-geo/geo-super-bureau.png`) : la page crie le même geste 362 fois et ne permet pas de voir d’un coup d’œil quels quartiers manquent de photo ou de texte. |

---

## 5. Référentiels — valeurs métier — `/super-admin/enums`

Code : `enums/page.tsx` (75), `components/admin/super/business-enums.tsx` (99) ; API
`GET /api/admin/enums` (`admin.php:241-242`, sans geste). Historique : la page était éditable, l'ajout,
la désactivation et l'édition des libellés ont été **retirés** (TCK-1055 à 1057, « ce que la console
écrivait n'était lu par personne ») ; libellés des listes par le dictionnaire (P06.12, TCK-2336).

**Fonctions existantes : à garder**

- « Enums métier », « Consultez les valeurs métier non techniques et leur usage. Elles ne se
  modifient pas depuis la console. » ; bandeau : « Les valeurs de ces listes vivent dans le code : en
  ajouter une demande un déploiement. Les enums techniques comme paiements, rôles et statuts internes
  restent verrouillés dans le code. »
- Liste à gauche : **4 listes** (Types de biens · 16 valeurs, Types de transaction · 2, Titres
  fonciers · 4, Périodes de loyer · 4) ; à droite, nom, description (« Catégories visibles dans les
  formulaires et les filtres de biens. ») et table compacte **Valeur · FR · EN · WO · Usage** (nombre
  de biens, pastille) ; valeur inactive grisée (`lent/enums-super-bureau.png`).

**Ce que voit chaque niveau** : `super_admin` tout ; `viewer` et `support` (par URL) : le titre, le
bandeau, puis « Erreur de chargement. Accès réservé aux super-administrateurs. Réessayer »
(`viewer/enums-viewer-bureau.png`) — un refus, dit en clair cette fois, mais habillé en erreur, avec
un « Réessayer » sans issue. Même rendu sur `/templates` (§ 6). Non compté à part : chantier F (le geste avant le lien).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | table | **La colonne « FR » affiche des libellés anglais que personne ne lit.** « land → Land », « house → House », « apartment → Apartment », « Deliberation », « Titre Foncier » : ce sont les libellés **de l'API**, alors que l'application affiche ceux du dictionnaire du front (« Appartement », « Terrain » : la colonne « Type » de `/properties` le montre, `lent/properties-super-bureau.png`). Le super-admin qui vérifie « comment s'appelle ce type pour les agences ? » lit une réponse fausse. Principe n° 5 : le front possède le texte affiché. |
| P3 | valeur | Une page entière, une entrée de colonne et un bandeau d'avertissement pour **26 valeurs en lecture seule**. Ce qui sert vraiment (l'**usage** : « 219 biens sont des appartements, 4 des fermes ») tient en une colonne. |
| P3 | libellés | « Enums métier », « enums techniques » ; colonne « WO » qui recopie le français (wolof en pause : non compté). |

**Téléphone** (lisible suffit) : le bandeau, la liste des quatre listes, puis la table de cinq colonnes, qui défile
dans sa boîte (`lent/enums-super-tel.png`). Pas de constat. Même verdict pour les propositions et les
quartiers (cartes empilées, quatre boutons qui passent à la ligne).

**Approches de maquette — Référentiels à quatre onglets** *(décision 12a ; bureau 1440 ; téléphone :
lisible, non conçu)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Quatre onglets, propositions en file** *(recommandée)* | « Équipements et tags · Quartiers · Propositions ⑤ · Valeurs métier » ; **Propositions** réunit équipements et quartiers en **une file** (filtre « Équipement / Quartier »), avec l'annonce source en lien et la carte pour un quartier ; **Quartiers** = la liste des approuvés avec colonnes « Photo » et « Texte » (« publié », « brouillon », « aucun ») et une **fiche de quartier** (photo, textes, annonces) ; **Équipements et tags** avec colonne « Annonces » et **fusion** ; **Valeurs métier** en lecture, libellés du dictionnaire | Une seule file, comptée dans la colonne ; les quartiers deviennent un objet ; le texte SEO se trouve | Ticket front pour réunir les deux files ; les textes de lieu changent de porte |
| **B — Quatre onglets fidèles aux pages** | Les quatre pages actuelles en onglets, sans refonte interne, propositions séparées en sous-onglets | Le moins de travail | Garde trois métiers sous « Quartiers » et les deux files à part |
| **C — Référentiels à trois onglets + « Textes des lieux » à part** | Comme A, mais les photos et textes de quartier rejoignent une entrée « Pages de lieu » (contenu publié) | Sépare le contenu éditorial (SEO) des listes | Une entrée de plus ; contraire à la lettre de 12a |

**Recommandation : A** ; l'emplacement des **textes de lieu** revient au porteur (décision 4). Les
**étiquettes CRM** sortent du catalogue des équipements en sous-filtre « Étiquettes des agences »
(décision 5).

---

## 6. Modèles de notification — `/super-admin/templates`

Code : `templates/page.tsx` (83), `components/admin/super/notification-templates.tsx` (220 :
`NotificationEventList`, `TemplateEditor`, `TemplatePreviewDialog`) ; API `admin.php:249-252`
(lire, modifier, prévisualiser), `Domain/Notifications/EditableNotificationEvents.php`,
`Services/Notifications/NotificationRenderer.php` (un gabarit **actif** de l'éditeur l'emporte sur
`lang/` pour l'e-mail et le SMS). Ticket : TCK-1124.

**Rôle business.** Corriger le texte d'un message que reçoivent les locataires et les bailleurs
(« Votre réservation BK-2026-001 est confirmée ») sans déploiement. Une erreur ici part par SMS à des
milliers de personnes ; un SMS trop long coûte deux ou trois fois plus.

**Fonctions existantes : à garder**

- « Templates de notification », « Contenus localisés FR / EN / WO pour les notifications email, SMS
  et push. »
- Liste des **événements** (nom, domaine) : **3** — Réservation confirmée (Réservation), Paiement
  reçu (Paiement), Maintenance créée (Maintenance) ; 5 couples événement × canal (`lent/templates-super-bureau.png`).
- *Éditeur* : nom, **clé technique** (« booking_confirmed »), **variables** en pastilles
  (`{{ booking.code }}`, `{{ user.first_name }}`…), bascule **Actif / Inactif**, **Prévisualiser**,
  **Enregistrer** ; canaux (EMAIL · SMS, seulement ceux qu'un envoi lit) ; langues (FR · EN · WO) ;
  **Sujet** (e-mail) ; **Corps** (12 lignes en e-mail, 6 en SMS) ; **compteur de segments SMS**
  (rouge au-delà de 6) ; erreur de l'API.
- *Prévisualisation* : dialogue « Prévisualisation » rendant sujet et corps avec les données
  d'exemple (`sample_data`).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | portée | **La page laisse croire qu'elle règle les notifications ; elle en règle 3 sur 139.** `NotificationCode` compte 139 codes ; `EditableNotificationEvents` en ouvre 3 à l'édition. Le sous-titre promet « email, SMS et **push** » : aucun canal push n'est éditable. Rien ne dit d'où viennent les autres messages ni pourquoi celui-ci et pas « loyer en retard ». |
| P2 | prévisualisation | **« Prévisualiser » montre la version enregistrée, pas la saisie.** La requête n'envoie que la langue (`previewNotificationTemplate(event, channel, locale)`, `lib/queries/super-admin.ts:570`) : on corrige une faute, on prévisualise, la faute est toujours là — ou, pire, on croit vérifier un texte qui n'est pas celui qui partira. |
| P2 | saisie | **Une modification se perd sans prévenir** en changeant d'événement ou de canal (l'éditeur est remonté par sa `key`), et « Enregistrer » ne dit rien quand il réussit (aucune confirmation, `notification-templates.tsx:73-79`). Aucun « modifié, non enregistré ». |
| P2 | SMS | **Le compteur de segments compte 160 caractères par segment** (`Math.ceil(length / 160)`) ; or l'API elle-même rappelle qu'**un texte accentué part en UCS-2** : « deux segments, c'est 134 caractères » (`NotificationRenderer.php`, en-tête). Un seul caractère hors de l'alphabet GSM — « ê », « ’ » typographique, « « » » — fait passer tout le SMS à 70 caractères par segment : le compteur peut sous-estimer le coût d'un facteur deux. |
| P3 | code | **Le texte d'exemple du corps casse le dictionnaire** : `IntlError: INVALID_MESSAGE: MALFORMED_ARGUMENT (Ex. : Bonjour {{ first_name }}…)` à chaque rendu (`lent.jsonl`, et pastille « 1 Issue » de `next dev`) : les doubles accolades ne sont pas échappées pour ICU. |
| P3 | libellés | « Templates », clé « booking_confirmed » sous le titre, « EMAIL », « Actif » qui est un bouton bascule sans dire ce qu'il active (« utiliser ce texte à la place du texte par défaut »). |

**Téléphone** (lisible suffit) : la liste des événements, puis 400 px de variables et de boutons
(« Actif », « Prévisualiser », « Enregistrer ») avant le champ « Sujet » (`lent/templates-super-tel.png`).
Lisible ; corriger un modèle au téléphone n'est pas un geste urgent. Pas de constat.

**Approches de maquette** *(bureau 1440 ; téléphone : lisible, non conçu)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Éditeur et aperçu côte à côte** *(recommandée)* | Liste des événements (avec « 3 sur 139 sont modifiables ici » et les autres grisés « texte fixe ») ; éditeur à gauche, **aperçu vivant** à droite (e-mail rendu, ou bulle SMS avec segments UCS-2 et coût), « Texte par défaut / Texte personnalisé », « Revenir au texte par défaut », « Modifié · non enregistré » | On voit ce qui partira, au caractère près ; la portée est dite | Demande que la prévisualisation accepte un corps (ticket API) |
| **B — Correctif** | Page actuelle, prévisualisation de la saisie, compteur UCS-2, confirmation d'enregistrement, sous-titre exact | Petit | La portée reste muette |

**Recommandation : A** (le porteur peut aussi décider d'ouvrir plus d'événements : décision 6).

---

## 7. Annonces — `/super-admin/announcements`

Code : `announcements/page.tsx` (20), `components/admin/super/announcements.tsx` (862 :
`AnnouncementsConsole`, formulaire, `LocaleFields`, ciblage par rôle et par agence) ; API
`admin.php:287-290` (liste, création, modification, désactivation) ; état dérivé de
`scopeCurrentlyVisible()` (aucune colonne d'état). Ticket : TCK-366.

**Rôle business.** Le seul canal par lequel la plateforme parle à **tous** ses utilisateurs dans
l'application : maintenance, nouveauté, incident de paiement. Un bandeau mal ciblé ou publié par
erreur s'affiche à des milliers de personnes ; un bandeau oublié reste en place des semaines.

**Fonctions existantes : à garder**

- « Annonces in-app », « Messages transverses ciblés par rôle, agence ou rollout progressif. »
- *Table « Annonces diffusées »* (« Broadcasts actifs, programmés ou expirés. », compte « 0 annonce ») :
  Titre · **État** (Brouillon · Programmée · En diffusion · Expirée) · Sévérité · Segment (« Rôles :
  Agent, Propriétaire · Agences : Dakar Immo » ou « Tous ») · Fenêtre (début) · Actions (« Éditer »,
  « Désactiver », « Inactive ») ; vide « Aucune annonce pour le moment · Publiez une annonce pour
  informer les utilisateurs de la plateforme. » ; chargement par pages.
- *Composer / Modifier l'annonce* (`lent/announcements-super-bureau.png`) : **trois blocs FR · EN ·
  WO** (titre et message, tous obligatoires, champ fautif désigné) ; **Début** (prérempli : maintenant)
  et **Fin** ; **Sévérité** (Info · Succès · Alerte · Critique) ; **Diffusion** (En diffusion ·
  Brouillon) ; **Rôles** en cases (Super-admin, Admin agence, Agent, Propriétaire, Prestataire ;
  « Aucun rôle coché : l'annonce n'est pas restreinte par rôle. ») ; **Agences** (recherche, jetons
  retirables ; « Aucune agence ciblée… ») ; **Rollout %** ; « Publier l'annonce » /
  « Enregistrer les modifications » ; notices « Cette annonce est en cours de diffusion : la
  correction s'applique immédiatement… » et « …elle le sera dès que la diffusion sera activée. »

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | composer | **Le formulaire publie à tout le monde, tout de suite et sans fin, par défaut, sans aperçu ni confirmation.** L'état initial est `isActive: true`, début = maintenant, pas de fin, aucun rôle ni agence (`emptyForm()`, `announcements.tsx:251-267`) : une fois les six champs de texte remplis, « Publier l'annonce » met le bandeau devant **tous** les utilisateurs, **sans date de fin**. Celui qui prépare un brouillon pour jeudi doit penser à basculer « Brouillon » ; rien ne l'y invite. Aucun aperçu du bandeau (où il s'affiche, à quoi il ressemble en « Critique »), aucun compte d'audience (« ≈ 3 400 personnes »), aucune confirmation. |
| P2 | lecture, niveaux | **Un refus ou une panne s'affichent « Aucune annonce pour le moment ».** La liste n'a pas d'état d'erreur (`announcements.tsx:310-314` et `:436-446`, seul `isLoading` est lu) : le `support` et le `viewer`, par URL, lisent « 0 annonce · Aucune annonce pour le moment · Publiez une annonce… » **et le composeur complet** à côté (`support/announcements-support-bureau.png`) ; le super-admin lirait la même chose si l'API tombait, alors qu'un bandeau est peut-être en diffusion. |
| P2 | ciblage | **On ne peut pas viser les locataires ni les clients.** Les rôles proposés sont Super-admin, Admin agence, Agent, Propriétaire, Prestataire (`ROLE_SLUGS`, `:74`) ; un locataire ne porte aucun rôle (le docblock de `RoleTargeting`, `:655-660`, rappelle qu'une annonce ciblée `tenant` « partait sans jamais atteindre personne »). Pour prévenir les locataires d'un incident Wave, il faut viser « Tous » ; il manque à l'API un **critère de public** (« a un bail actif », « a réservé »), pas un rôle de plus. « Rollout % » n'est pas expliqué (au hasard ? par compte ? stable d'une visite à l'autre ?). |
| P2 | état | **« Brouillon » et « désactivée » se confondent** (le docblock le dit : la base ne les distingue pas) ; on ne la relance qu'en ouvrant « Éditer » et en rebasculant « En diffusion ». La table ne montre ni la fin ni combien l'ont fermée. |
| P2 | langues | **Le wolof est obligatoire** (titre et message, refus 422 de l'API) alors qu'il est **en pause** pour tout le dépôt depuis le 2026-10-16 : l'opérateur doit recopier le français dans le bloc WO pour publier. Décision au porteur (décision 7). |
| P3 | libellés | « in-app », « Broadcasts », « Rollout % », « cross-tenant », « Segment », « Sévérité : Alerte » (ambigu avec les Alertes de l'accueil). |

**Téléphone** (lisible suffit) : la table (colonnes qui défilent dans leur boîte), puis le composeur en une colonne, sous elle
(`lent/announcements-super-tel.png`). Lisible ; publier un bandeau n'est pas un geste urgent. Pas de
constat.

**Proposition — bureau**

- **Une liste, un composeur en trois temps** : *Message* (FR, EN ; WO selon décision 7), *Public*
  (rôles, **critère locataires et clients** selon décision 8, agences, part progressive expliquée, **compte d'audience**),
  *Quand* (début, **fin proposée à 7 jours**), puis **aperçu** réel du bandeau (bureau, téléphone,
  quatre sévérités) et « Programmer » ou « Publier maintenant… » avec confirmation qui répète le
  public (« 3 412 personnes, jusqu'au 10 déc. »).
- **Par défaut : brouillon**, jamais « en diffusion ».
- Table : État, Public, Du … au …, « Fermée par 312 personnes », actions « Modifier · Dupliquer ·
  Arrêter / Relancer ».

**Approches de maquette** *(bureau 1440 ; téléphone : lisible, non conçu)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Liste + composeur en tiroir avec aperçu** *(recommandée)* | Table pleine largeur ; « Nouvelle annonce » ouvre un tiroir de 560 px : Message · Public · Quand · Aperçu ; confirmation avec audience | La table respire ; l'aperçu et l'audience préviennent l'erreur | Demande un compte d'audience à l'API |
| **B — Page actuelle corrigée** | Deux colonnes gardées ; défaut « Brouillon », fin requise, aperçu sous le formulaire, confirmation | Petit | Le formulaire reste à côté de la table, serré |
| **C — Assistant plein écran** | Trois étapes, aperçu final | Le plus sûr | Lourd pour corriger une coquille |

**Recommandation : A.**

---

## Navigation de la famille

**Aujourd'hui** : sept entrées dans deux groupes de la colonne. « Opérations » porte Biens et
Modération (avec KYC, agences, utilisateurs…) ; « Contenu » porte Tags (› Équipements proposés),
Quartiers proposés, Enums, Templates, Annonces. Le `support` ne voit que Modération ; le `viewer`
rien. Seule la Modération a une pastille (« 99+ »).

**Proposé** (coque c, famille « Confiance » du rail) :

```
CONFIANCE
  Modération       99+   → onglets Biens · Avis · Conversations (Conversations : super-admin seul)
  Biens
  Référentiels      5    → onglets Équipements et tags · Quartiers · Propositions ⑤ · Valeurs métier
  Annonces          ●    (point quand une annonce est en diffusion)
  Modèles de notification
```

`support` : la famille ne montre que **Modération** (lecture, deux onglets). `viewer` : la famille
disparaît du rail. Toute URL de la famille ouverte par un niveau sans droit rend l'état « réservé »
de la coque (famille 08, « Le geste avant le lien »), jamais une liste vide, des zéros ou « Erreur de
chargement ».

**Parcours relevés et leur coût**

| Tâche | Aujourd'hui | Proposé |
|---|---|---|
| Super-admin, téléphone : trancher un avis signalé | Menu → Modération → défiler 760 px → trouver la ligne → glisser vers « Traiter » → défiler sous 20 lignes → décider **sans lire l'avis** | Onglet « Modération » → carte → dossier (texte, note, signalements) → décision : 3 gestes |
| Super-admin : nettoyer les doublons d'un bien | 4 lignes à trouver et trancher une à une (ou cocher à la main) | Une ligne « Doublon ×4 » → original et copie côte à côte → « Masquer » : 1 décision |
| Super-admin : retirer une fausse annonce trouvée dans le catalogue | « … » → « Dépublier » : retirée **sans verrou ni motif**, l'agence la republie | « Retirer du site… » (dialogue de la modération) : verrou, motif, agence prévenue |
| Super-admin : voir s'il y a des quartiers proposés | Ouvrir la page : aucune pastille | Pastille « Référentiels 5 » et ligne de l'accueil |
| Super-admin : publier un bandeau de maintenance pour jeudi | Formulaire : penser à décocher « En diffusion », poser début et fin, recopier en WO | « Nouvelle annonce » → brouillon par défaut → aperçu → « Programmer » |
| `support` : répondre « où en est mon annonce signalée ? » | Modération → chercher → « Traiter » → panneau de décision qu'il ne peut pas utiliser | Modération → dossier en lecture → « Copier le lien » |
| `viewer` : tuile « Biens publiés » de l'accueil | « Aucun bien à afficher » (faux) | La tuile n'est pas un lien pour lui (famille 08) ; l'URL rend « réservé » |

---

## Transversal

- **Le geste avant le lien, encore.** Aucune page de la famille ne lit `usePlatformAbilities`. Selon
  la route, un niveau sans droit voit trois choses différentes : un **refus** sous des zéros
  (modération), une **liste vide** (biens), une **panne** (« Erreur de chargement… Réessayer »,
  propositions), ou **toute la page d'écriture** (tags). Règle de la famille 08 à appliquer page par
  page.
- **Décider sans voir.** Modération (avis, biens, doublons), propositions (l'annonce source),
  modèles (prévisualisation de l'enregistré), annonces (aucun aperçu) : la famille qui publie et
  retire du contenu ne **montre** jamais l'objet au moment de la décision.
- **Textes écrits par l'API** : raisons de la file (« Bien en attente de validation », « photo »),
  libellés des valeurs métier (« Land »), noms des événements de notification : principe n° 5.
- **Anglicismes** : cross-tenant, items, tags, amenités, slug, enums, templates, in-app, broadcasts,
  rollout, back-office.
- **`<title>`** « Takussan — Immobilier au Sénégal » sur les huit pages.

---

## Synthèse

**Chantiers classés**

| # | Chantier | Pages | Sév. max | Effort | Pourquoi d'abord |
|---|---|---|---|---|---|
| A | **Modération : dossier qui montre l'objet, une ligne par objet, trois onglets** (dont Conversations), `support` en lecture, téléphone conçu | `/moderation` (+ tickets API : texte et note de l'avis, photos et original du doublon, regroupement, signalements de conversation à états) | P1 | L | Le geste quotidien du super-admin ; ferme 4 P1 |
| B | **Biens : lire par la console, un seul « Retirer du site » avec verrou, confiance visible** | `/properties` | P1 | M | Une fausse annonce « retirée » revient ; le `viewer` lit une fausse réponse |
| C | **Annonces : brouillon par défaut, aperçu, audience, confirmation, locataires ciblables** | `/announcements` | P1 | M | Un clic met un bandeau sans fin devant tous les utilisateurs |
| D | **Référentiels à quatre onglets** : une file de propositions comptée, quartiers comme objet (photo, texte), usage et fusion des équipements, libellés du dictionnaire | `/tags`, `/tags/proposals`, `/geo`, `/enums` | P2 | M | Décision 12a ; files invisibles |
| E | **Modèles : aperçu de la saisie, portée dite, compteur UCS-2** | `/templates` | P2 | S | Évite un SMS faux ou deux fois trop cher |
| F | **Le geste avant le lien** dans les huit pages | toutes | P1 | S | Même règle que 08 |

**Comptes** : 8 pages auditées (7 sections) et un onglet à créer.
**P0 = 0 · P1 = 7 · P2 = 26 · P3 = 11.**
Détail : modération 4 P1 · 7 P2 · 1 P3 ; biens 2 P1 · 3 P2 · 1 P3 ; tags 0 P1 · 3 P2 · 2 P3 ;
propositions et quartiers 0 P1 · 4 P2 · 2 P3 ; valeurs métier 0 P1 · 1 P2 · 2 P3 ; modèles 0 P1 · 4 P2 ·
2 P3 ; annonces 1 P1 · 4 P2 · 1 P3 ; (signalements de conversation : P1 de la famille 08, non recompté).

**Correctifs qui n'attendent pas de maquette** (sans choix de design) :

- modération : rendre la page au `support` **sans** prise en charge, motif, décisions ni lot (F) ;
- modération : renommer « Rapporteur » en « Auteur » pour un avis, « Détection automatique » pour un
  doublon, et ne plus afficher l'e-mail de l'auteur (A) ;
- modération : traduire le signal du doublon (« Même photo… ») dans la colonne « Raison » (A) ;
- modération, propositions, tags : rendre l'état « réservé » au lieu des zéros, de « Erreur de
  chargement » et des boutons d'écriture (F) ;
- biens : ne plus lire `/api/properties` sous un niveau sans droit — afficher « réservé » plutôt que
  « Aucun bien » (B) ;
- annonces : `isActive: false` par défaut, et un état d’erreur pour la liste (C) ;
- modèles : prévisualiser la saisie (ticket API : accepter `templates` dans `preview`), compter les
  segments en UCS-2 dès qu'un caractère hors GSM est présent, confirmer l'enregistrement, échapper
  `{{ }}` dans `bodyPlaceholder` (E) ;
- valeurs métier : lire les libellés au dictionnaire du front (`enums.*`), comme le nom des listes (D) ;
- donner un `<title>` aux huit pages.

## Décisions qui reviennent au porteur

1. **La forme de la modération.**
   a) **Liste + dossier** (approche A du § 1) : trois onglets à compte, liste compacte groupée par
   objet, dossier de 480 px qui montre l'objet jugé ; au téléphone, le dossier en plein écran.
   b) **Une carte à la fois** (B) : un élément plein écran, trois décisions, « Suivant ».
   c) **Table enrichie** (C) : la table actuelle groupée et renommée, panneau gardé.
   **Recommandation : a**, avec b comme mode « une à la fois » au téléphone. a garde la vue
   d'ensemble dont le `support` a besoin ; c laisse la table déborder et l'objet hors de vue.

2. **Les signalements de conversation : jusqu'où dans le premier lot.**
   a) **Onglet avec états et décisions** : ticket API (état, décision motivée, regroupement par fil,
   participants, agence et bien du fil), onglet complet.
   b) **Onglet en lecture d'abord** : la liste actuelle de l'API (motif, commentaire, signalant,
   type de fil, date), sans décision ; les états viennent ensuite.
   c) **Une simple ligne sur l'accueil** (« 2 conversations signalées ») menant à une liste.
   **Recommandation : b puis a.** b se livre sans toucher l'API et ferme le « signalement dans le
   vide » ; a demande de décider ce que la plateforme **fait** d'un fil signalé (avertir ? restreindre ?),
   ce qu'ADR-0114 a laissé ouvert.

3. **Retirer un bien depuis le catalogue.**
   a) **Un seul geste « Retirer du site… »** : celui de la modération (verrou, motif, agence
   prévenue) ; « Dépublier » sans verrou quitte la console.
   b) **Garder les deux**, en nommant la différence (« Dépublier (l'agence peut republier) » /
   « Masquer et verrouiller »).
   c) **Aucune action dans le catalogue** : il ne sert qu'à retrouver ; on agit en modération.
   **Recommandation : a.** Un retrait par la plateforme doit tenir, et laisser une trace motivée ;
   c oblige à faire passer un retrait urgent par une file.

4. **Où vivent les textes et photos de quartier (contenu SEO, ADR-0141).**
   a) Dans **Référentiels › Quartiers**, sur une fiche de quartier (photo, textes, annonces).
   b) Dans une entrée à part « **Pages de lieu** » (contenu publié), Référentiels gardant les seules
   listes.
   c) Rester un bouton « Textes » sur la ligne, comme aujourd'hui.
   **Recommandation : a.** Le quartier devient un objet qu'on ouvre ; c'est déjà la clé de la page
   publique. b se justifie si les pages de ville (chantier SEO) prennent de l'ampleur.

5. **Les étiquettes CRM des agences.**
   a) **Sous-filtre « Étiquettes des agences »** dans l'onglet « Équipements et tags », séparé des
   équipements par défaut.
   b) **Retirées de la console** : elles appartiennent aux agences.
   c) Inchangé.
   **Recommandation : a.** On garde la main (nettoyer une étiquette injurieuse) sans mêler un
   vocabulaire de clients aux filtres de la recherche publique.

6. **Les modèles de notification.**
   a) **Dire la portée** (« 3 événements sur 139 sont modifiables ici ») et livrer l'éditeur A.
   b) **Ouvrir plus d'événements** à l'édition (loyer en retard, quittance, visite confirmée) : ticket
   API par événement.
   c) **Retirer la page** : les textes vivent dans `lang/` et passent par un déploiement.
   **Recommandation : a**, b au cas par cas quand un texte doit changer sans déploiement. c n'est
   justifié que si personne n'a modifié un modèle depuis TCK-1124.

7. **Le wolof dans les annonces, pendant la pause.**
   a) **WO facultatif** pendant la pause : un bloc WO vide reprend le français (comme le repli du
   dictionnaire), l'API acceptant l'absence.
   b) **WO prérempli** par le français, modifiable.
   c) Inchangé : WO obligatoire.
   **Recommandation : a.** Même règle que le dictionnaire (une clé neuve porte en WO le français) ;
   b fait croire à une traduction.

8. **Le ciblage des annonces.**
   a) **Un critère de public** à l'API (« locataires : bail actif », « clients : réservation ou
   visite »), à côté des rôles, et un compte d'audience.
   b) Seulement « locataires » (bail actif).
   c) Inchangé.
   **Recommandation : a.** Les locataires sont le public d'un incident de paiement ; sans critère, on
   vise « Tous ». Ce n'est pas un rôle (aucun utilisateur ne porte `tenant`) : ticket API.

### Retenu (délégué, 2026-12-03)

Le porteur a délégué le choix (« valide tes propres recommandations après mûre réflexion, sois
ambitieux », 2026-12-03). Retenu : **1a · 2a (ajusté) · 3a · 4a · 5a · 6a · 7a · 8a**, maquettes des
approches recommandées.

- **2 — ajusté.** Plutôt que b puis a, l'onglet Conversations se livre **avec ses états et une
  décision motivée** dès ce lot : « À traiter » → « Traité » (motif : sans suite, ou traité par une
  action qui existe déjà — bloquer un compte, retirer un bien, prévenir l'agence), regroupement par
  fil, participants, agence et bien du fil, **jamais le contenu des messages**. **Aucune sanction
  neuve** sur le fil lui-même (geler, restreindre) : ADR-0114 l'a laissé ouvert, et l'inventer ici
  serait trancher une politique produit à la place du porteur. Ticket API.
- **6** : la portée est dite ; l'ouverture d'autres événements à l'édition reste au cas par cas.
- **7** : conforme à la pause du wolof (une clé neuve porte en WO le texte français).
