# Famille 9 — Console `/super-admin` : comptes et agences

> Audit du 2026-12-03 sur `docs/audit-console-super-admin` (2006cf23f). Méthode, sévérités et limites :
> [README](README.md). Forme et cadre : [famille 08](08-console-coque-et-accueil.md), dont les décisions
> du porteur du 2026-12-03 (coque **c**, décisions 1a → 12a) ne sont pas rouvertes ici : chaque
> approche ci-dessous se place **dans la coque c** (rail de six familles, colonne de la famille
> « Comptes », niveau de l'opérateur affiché, « Aller à », densité ×0,9, lignes de table de 40 px).
> Bureau 1440 × 900, téléphone 390 × 844 tactile, Chrome jetable à soi (CDP direct), connecté par le
> jeton d'opérateur de la vraie connexion, `next dev` sur `localhost:3001`.
> Opérateurs : `super@takussan.sn` (`super_admin`), `viewer@audit.takussan.sn` (`viewer`),
> `support@audit.takussan.sn` (`support`). Captures : `scratchpad/audit-console/captures/f09/`
> (non versionnées).

**Qui vient ici, et pour quoi.** La famille « Comptes » réunit tout ce qui touche à **qui** est sur
Takussan : les agences, les personnes, et les opérateurs de la console.

- **`super_admin`** y **décide** : il valide un KYC (une agence ne publie et n'est reversée qu'avec
  lui), approuve un passage en agence (un compte individuel devient une agence professionnelle et prend
  l'abonnement Pro, ADR-0104 § 6), suspend une agence, efface un compte, ouvre une session de lecture
  « en tant que » (impersonation, ADR-0055), coopte ou retire un opérateur, répond à une demande de
  droits dans le délai légal (ADR-0044 § 4 : 30 jours, loi n° 2008-12). Il vient au bureau, et au
  **téléphone pour le KYC** (geste urgent, décision 2 du porteur).
- **`support`** y passe sa journée côté **personnes** : il retrouve quelqu'un (« elle ne reçoit pas
  son code »), lit sa fiche, débloque, réinitialise la double authentification, ferme les sessions,
  bloque. Il lit les agences et leurs équipes (`platform.users.view`), sans KYC ni abonnement à
  décider.
- **`viewer`** (associé, investisseur, comptable) n'y lit que **les agences** : combien, lesquelles
  vérifiées, ce qu'elles pèsent (`platform.agencies.view`). Ni les personnes, ni les équipes, ni le
  KYC (ADR-0047 § 1 ; l'API refuse `agencies/{id}/team` et `agencies/{id}/kyc`).

**La mesure de succès de la famille** : (1) une agence qui attend Takussan (KYC déposé, passage
demandé) est **décidée dans la journée**, en un écran, sans passer par trois pages pour découvrir
qu'une condition manque ; (2) le support répond à « que se passe-t-il pour cette personne ? » depuis
**une** fiche, sans aller chercher l'agence ou le journal ailleurs ; (3) aucun niveau ne tombe sur un
bouton qu'il ne peut pas suivre, un onglet refusé ou un refus déguisé en panne ; (4) une demande de
droits n'atteint jamais son échéance sans qu'on l'ait vue venir.

**Limites de l'environnement relevées**

- **Machine chargée** (`load average` 26 à 33 sur 8 cœurs pendant l'audit, autres agents d'audit en
  parallèle). La première page de chaque session restait parfois en squelette plus de 80 s (compilation
  de `next dev`, l'API répondant en moins de 2 s mesurées par `curl`) ; elle a été recapturée. **Aucune
  lenteur n'est comptée comme un défaut**, sauf un squelette qui ne se résout jamais pour une cause
  établie au code (§ 2, onglet Abonnement du `viewer`).
- **Données de démo** (signalées une fois, jamais comptées) : 4 agences ; 1 seule demande de passage
  (Studio de Aminata, sans pièce jointe, demandeur « User #50 » — ce dernier vient du **code**, § 3) ;
  3 dossiers KYC tous « À compléter », expirés depuis 2020-2024, **aucun « Soumis »** : la décision KYC
  (Vérifier / Rejeter) est décrite **au code** ; activité datée de 2027 ; agence « Studio de Aminata »
  marquée vérifiée sans dossier KYC.
- **Registre des demandes de droits vide**, et l'API n'a pas de route de suppression : aucune demande
  n'a été créée. La table est décrite **au code** (`PrivacyRequestsConsole.tsx`), le vide et le
  dialogue de saisie sont capturés.
- **Impersonation** : décrite au code et par son dialogue ouvert, **jamais validée** (la personne est
  prévenue).
- **Lecture seule** : aucune décision prise. Les clics scriptés sur les déclencheurs de dialogue
  (« Nouvelle agence », « Impersonifier », « Inviter », « Enregistrer une demande », « Vérifier »,
  « Rejeter ») n'ont pas ouvert les dialogues dans le Chrome sans tête (captures sans dialogue sous
  `f09/dialogues/`) : **leur contenu est décrit au code** (composant et dictionnaire `fr.json`).
  Les états d'API cités (403, 422, contenu des réponses) ont été relevés par appel direct avec le
  jeton de chaque niveau.
- **Les approches** (Pour / Contre) jugent l'API sur sa lecture actuelle : là où une approche demande un
  champ ou une route, c'est dit.

## Pages

1. [Agences : `/super-admin/agencies`](#1-agences--super-adminagencies)
2. [Fiche d'agence : `/super-admin/agencies/[id]`](#2-fiche-dagence--super-adminagenciesid)
3. [Passages en agence : `/agency-upgrade-requests` et `/[id]`](#3-passages-en-agence--super-adminagency-upgrade-requests-et-id)
4. [KYC : `/super-admin/kyc`](#4-kyc--super-adminkyc)
5. [Utilisateurs : `/super-admin/users`](#5-utilisateurs--super-adminusers)
6. [Fiche d'utilisateur : `/super-admin/users/[id]`](#6-fiche-dutilisateur--super-adminusersid)
7. [Opérateurs : `/super-admin/super-admins`](#7-opérateurs--super-adminsuper-admins)
8. [Demandes de droits : `/super-admin/privacy-requests`](#8-demandes-de-droits--super-adminprivacy-requests)

Puis : [Navigation de la famille](#navigation-de-la-famille), [Transversal](#transversal),
[Synthèse](#synthèse) et [Décisions qui reviennent au porteur](#décisions-qui-reviennent-au-porteur).

---

## 1. Agences — `/super-admin/agencies`

Code : `app/(super-admin)/super-admin/agencies/page.tsx` (275), `components/admin/super/AgencyModerationCard.tsx`
(223), `agency-moderation.ts` (transitions, gestes), `AgencyOnboardingDialog.tsx`, `retour-de-liste.ts`.
API : `AgencyModerationController` (`index`, `verify`, `suspend`, `unverify`, `reinstate`),
`AgencyOnboardingController::store`. Tickets : TCK-292, TCK-390, TCK-505, TCK-600, TCK-1742.

**Rôle business.** La liste des clients payants de Takussan. Le super-admin y voit qui est en
règle, qui attend, qui pose problème ; le `viewer` y suit le parc. Chaque agence vérifiée est un
abonnement et un flux de loyers ; chaque agence bloquée à tort est un client perdu.

**Fonctions existantes : à garder**

- `PageHeader` « Agences », sous-titre « Modération cross-tenant — vérification, suspension, retrait
  de vérification. », bouton **« Nouvelle agence »** (assistant en 3 étapes : Agence — nom, devise
  XOF par défaut, slug, e-mail, téléphone, adresse ; Administrateur — prénom, nom, e-mail, téléphone,
  langue ; Récapitulatif — « Ouvrir l'agence » ; toast « invitation envoyée à … »).
- *Filtres* (`FilterBar`, 2 rangées de 3) : **statut** (Tous, Active, Inactive, Suspendue) et
  **vérification** (Vérifiées ou non, oui, non) **dans l'URL** (TCK-1742, liens de l'accueil
  `?status=` et `?is_verified=1`), recherche « nom, slug, e-mail » différée, **créée à partir du /
  jusqu'au**, **tri** (création récente / ancienne, nom A→Z / Z→A, plus de membres, plus de biens) ;
  compte « 4 résultats », « Réinitialiser » (désactivé sans filtre).
- *Cartes* (2 colonnes dès `lg`) : logo ou initiales, **nom** (lien vers la fiche, qui porte la
  requête de la liste pour son retour), `/slug`, pastilles **statut** (Active vert, Inactive neutre,
  Suspendue rouge) et **Vérifiée** ; E-mail, Licence, Membres, Biens, Créée le, Dernière activité ;
  boutons « Ouvrir » et les **transitions permises** (`transitionsDeModeration` : Vérifier, Suspendre,
  Dévérifier ; une agence suspendue n'a que « Lever la suspension »), **filtrées par geste**
  (`platform.agencies.suspend` pour suspendre ; vérifier et dévérifier au `super_admin`).
- *Confirmation* (`ConfirmActionDialog`) : titre, description de l'effet (« Ses annonces quittent le
  site et son équipe passe en lecture seule… »), **phrase à retaper** (VERIFIER, SUSPENDRE,
  DEVERIFIER, LEVER), **motif** pour suspendre et lever ; l'erreur de l'API reste dans la modale.
- *États* : squelette (4 cartes), erreur (message de l'API), vide « Aucune agence », pagination
  (15 par page).

**Ce que voit chaque niveau**

| Niveau | Voit | Peut |
|---|---|---|
| `super_admin` | tout | créer, vérifier, suspendre, dévérifier, lever |
| `support` | la liste, « Ouvrir », **« Nouvelle agence »** | rien : `platform.agencies.suspend` n'est pas dans sa matrice (`PlatformAbility::forLevel`), les cartes masquent bien les transitions ; « Nouvelle agence » reste et mène au refus |
| `viewer` | la liste, **« Nouvelle agence »** | rien ; l'assistant s'ouvre, se remplit sur 3 étapes, et l'API refuse (`admin.agencies.store` sans geste) |

**Ce qui marche**

- Les transitions proposées sont **celles qui changent quelque chose**, et leur confirmation dit
  l'effet réel (TCK-600) : la suspension annonce ce que l'agence et ses locataires vont vivre.
- Statut et vérification se partagent par lien et survivent au retour de la fiche.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `super_admin` | **« Vérifier » est offert sur des agences qui ne peuvent pas l'être.** Sur 4 agences, 3 portent « Vérifier » (`agencies-super-bureau.png`) ; leur KYC n'est pas vérifié (3 dossiers « À compléter »). L'API refuse alors, **après** la phrase « VERIFIER » retapée : `abort_code_unless($agency->kycDossier?->status === Verified, 422, 'agency.kyc_not_verified')` (`AgencyModerationController.php:193`). Or **valider le KYC vérifie déjà l'agence** (`KycWorkflowService.php:232-236` pose `status = active`, `is_verified = true`). Il existe donc **deux gestes pour une seule décision**, dont l'un ne réussit que si l'autre a déjà été fait — auquel cas il ne sert plus à rien. La carte ne montre pas l'état du KYC qui l'expliquerait. |
| P1 | `viewer` | **« Nouvelle agence » est offert au `viewer`** (`agencies-nouvelle-viewer-bureau.png`, `dialogues/`) : `AgencyOnboardingDialog` ne lit aucun geste, l'API `POST admin/agencies` n'en déclare aucun (`admin.php:85`, `super_admin` seul). L'opérateur en lecture remplit deux étapes de formulaire, puis reçoit un refus. Même défaut pour le `support`. |
| P2 | carte | **La carte ne dit pas ce qui décide.** Ni l'état du **KYC** (à compléter, soumis depuis 3 j, vérifié jusqu'au …, expiré), ni le **plan** et l'état de l'abonnement, ni un **passage en agence en cours**, ni le revenu. Elle montre le **slug** (`/dakar-immo`), un numéro de licence et deux dates. Pour savoir quelle agence attend Takussan, il faut ouvrir les quatre. |
| P2 | liste | **Des cartes, pas une table.** À 4 agences, la page tient ; à 200, 15 cartes de 184 px par page ne se comparent pas (pas de colonnes à trier, tri par menu). Chaque carte répète 3 boutons de modération, dont **« Suspendre » à un clic** de la liste (la phrase protège, mais la liste invite au geste le plus grave). |
| P2 | filtres | **Recherche, dates, tri et page ne sont pas dans l'URL** (`page.tsx:93-98`, laissé au « reste de P168.04 ») : le retour de la fiche les perd. Il n'y a pas de filtre par **état KYC**, par **plan**, ni « avec un passage en cours ». |
| P3 | libellés | « Modération cross-tenant » (jargon ; le glossaire écarte *tenant*, qui désigne le locataire dans le code), « Dévérifier », « Licence » sans dire laquelle, « Recherche en cours… » lu par le lecteur d'écran à chaque frappe. |
| P3 | page | `<title>` générique « Takussan — Immobilier au Sénégal » (page client sans `generateMetadata`), alors que la fiche a le sien. |

**Proposition — bureau**

Une **table de 40 px** par ligne (coque c), triable par colonne : Agence (nom, ville) · **KYC**
(pastille + échéance : « Soumis il y a 3 j », « Vérifié jusqu'au 12 mars 2027 », « Expiré ») ·
**Plan** (Pro, Essai jusqu'au …, Gratuit) · Biens publiés · Membres · Revenu 30 j · Dernière
activité · statut. **Une seule action par ligne, contextuelle** : « Examiner le KYC » quand il attend,
« Ouvrir » sinon. Suspendre et lever passent **dans la fiche** (§ 2). « Vérifier » et « Dévérifier »
disparaissent comme gestes séparés : la vérification **est** la décision KYC (décision 1).
Filtres en jetons au-dessus de la table : « KYC à examiner (1) · Passage en cours (1) · Suspendues
(0) · Essai qui finit sous 7 jours », tous dans l'URL. « Nouvelle agence » au `super_admin` seul.

**Proposition — téléphone** *(lisible suffit)* : la liste en lignes de 64 px (nom, ville, pastille
KYC, plan), filtres en jetons défilants, aucune action de modération.

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Table de pilotage** *(recommandée)* | Table de 40 px, colonnes KYC, plan, biens, revenu, activité ; jetons de file ; une action contextuelle par ligne | Se compare et se trie ; dit d'un coup d'œil qui attend ; tient à 200 agences | Demande à l'API l'état KYC et le plan dans la liste (aujourd'hui : `members_count`, `properties_count` seuls) |
| **B — Cartes enrichies** | Les cartes actuelles, avec une bande KYC et plan, une seule action | Changement modéré ; lisible au téléphone | Toujours 2 colonnes à parcourir ; ne se trie pas d'un coup d'œil |
| **C — Liste et fiche côte à côte** | Table étroite à gauche (nom, KYC, plan), fiche résumée à droite (§ 2, en panneau) | Passe d'une agence à l'autre sans quitter la liste | Duplique la fiche ; la fiche entière reste nécessaire pour les onglets |

**Recommandation : A**, avec la fusion « Vérifier = décision KYC » (décision 1).

---

## 2. Fiche d'agence — `/super-admin/agencies/[id]`

Code : `agencies/[id]/page.tsx` (22), `components/admin/super/agency-detail.tsx` (640 :
`AgencyDetailPage`, `AgencyDetailHeader`, `AgencyModerationActionsMenu`, `AgencyHealthStrip`,
`AgencyKycTab`, `AgencyTeamTab`, `AgencyPropertiesTab`, `AgencyTransactionsTab`),
`components/kyc/kyc-components.tsx` (`KycDossierTimeline`, `KycReviewPanel`),
`components/billing/AdminAgencySubscriptionPanel.tsx` (219). API : `AgencyDetailController`
(`show`, `health`, `properties`, `team`), `KycController::agency`, `AgencySubscriptionController`.

**Rôle business.** La fiche est l'endroit où le super-admin **comprend une agence** avant de décider
(vérifier, suspendre, changer son plan, lui accorder une dérogation), et où le support répond à
« qui travaille chez Dakar Immo ? ». C'est aussi la cible de la file KYC (« Ouvrir l'agence et son
dossier KYC ») et des passages en agence.

**Fonctions existantes : à garder**

- `<title>` « Détail agence » ; « ← Retour aux agences » (rend la requête de la liste, TCK-1742).
- *En-tête* : logo, surtitre « Agence cross-tenant », **nom** (H1), pastilles statut et
  « Vérifiée » / « Non vérifiée », « Inscrite le … », ville ; **« Profil public »** (lien externe) ;
  si suspendue, **bandeau rouge** « Suspendue depuis le … » et le **motif** (ADR-0048).
- *Bande « Actions de modération »* (surface sombre `dark`, TCK-471) : « Chaque action demande une
  double confirmation. » ; Vérifier, Suspendre, Dévérifier ou Lever, filtrés par geste ; même
  confirmation que la carte. Masquée quand le niveau n'a aucune transition.
- *Santé de l'agence* : 6 tuiles — Biens actifs, En modération, Transactions 30 j, Revenu 30 j
  (F CFA), Dernier paiement, Plaintes ouvertes.
- *Onglets* (ruban qui défile au téléphone ; `?tab=` dans l'URL, KYC par défaut, P168.05) :
  - **KYC** : frise du dossier (créé, soumis, décision ou rejet, motif) et **panneau d'examen**
    (pièces requises fournies ou manquantes, motif, « Vérifier » / « Rejeter » seulement si
    `submitted`, motif de 5 caractères au moins pour rejeter, toasts) ;
  - **Abonnement** : résumé (plan, statut, période, commission, quotas biens/agents, dérogations
    actives) ; **« Modifier les dérogations »** (commission, quotas biens, agents, succursales ; champ
    vide = valeur du plan ; TCK-2222) ; **« Changer de plan »** (plan, commission et quota dérogés,
    « Affecter ») et **« Clore l'abonnement »** ;
  - **Équipe** : 10 membres (nom, e-mail, rôles), total, « Voir tout » → `/users?agency=…` ;
  - **Biens** (« Portefeuille ») : 8 biens (titre, référence, statut, prix), total, « Voir tout » →
    `/properties?filter[agency_id]=…` ;
  - **Transactions** : nombre et revenu sur 30 jours, dernier paiement.
- *États* : squelette de page ; erreur « Impossible de charger cette agence. » avec le retour ;
  squelette par onglet. Panneaux montés à la demande (une requête par onglet ouvert).

**Ce que voit chaque niveau**

| Niveau | Onglet par défaut | Ce qui se passe |
|---|---|---|
| `super_admin` | KYC | tout fonctionne ; bande de modération à 3 boutons |
| `support` | KYC | **« Impossible de charger le dossier KYC. »** (403 `auth.super_admin_required` lu comme une panne, `agencies_1-support-bureau.png`) ; Équipe lisible ; « Voir tout » des biens mène à `/properties`, fermé (`super_admin`) |
| `viewer` | KYC | même erreur KYC ; **Équipe : « Aucun membre rattaché. »** alors que l'API a **refusé** (403 `platform.ability_missing`) et que l'agence en compte 21 (`agencies_1_tab_team-viewer-bureau.png`) ; **Abonnement : squelette qui ne se résout pas** (relevé > 80 s, `agencies_1_tab_subscription-viewer-bureau.png`) : le panneau attend aussi `GET admin/plans`, refusé au `viewer` |

**Ce qui marche**

- L'en-tête et la santé disent en une ligne si l'agence vit (118 biens actifs, 76 transactions,
  138 M F CFA sur 30 jours).
- La suspension s'affiche avec son motif ; les dérogations se modifient **sans** clore l'abonnement.
- Le `?tab=` rend l'onglet partageable (« regarde son abonnement »).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | `viewer`, `support` | **La fiche s'ouvre sur un onglet refusé, et les refus se lisent comme des faits.** L'onglet par défaut est KYC (`agency-detail.tsx:146`), réservé au `super_admin` : « Impossible de charger le dossier KYC. ». Pour le `viewer`, l'onglet Équipe dit **« Aucun membre rattaché. »** quand l'API refuse : `AgencyTeamTab` reçoit `teamQuery.data?.data ?? []` et ne lit jamais l'erreur (`agency-detail.tsx:254-260`). Un associé lit qu'une agence de 21 personnes n'a personne. Les onglets ne sont pas filtrés par geste. |
| P1 | Abonnement | **« Clore l'abonnement » part au premier clic.** Bouton rouge, `onClick={() => cancelMutation.mutate()}`, sans confirmation ni motif (`AdminAgencySubscriptionPanel.tsx:103`). Clore coupe les quotas et la commission négociée d'un client payant ; suspendre une agence, moins grave pour le revenu, demande une phrase et un motif. « Affecter » un autre plan part aussi sans récapitulatif. |
| P1 | Abonnement, `viewer` | **Le formulaire d'abonnement est monté pour le `viewer`**, qui ne peut rien y faire : le panneau ne lit aucun geste, attend `admin/plans` (refusé) et reste en squelette ; une fois les essais épuisés, il rendrait « Changer de plan » et « Clore » actifs (`if (subscriptionQuery.isLoading \|\| plansQuery.isLoading)`, `:68`). Un comptable vient lire un plan, il trouve un écran vide. |
| P2 | modération | **« Vérifier » proposé sur une agence dont le KYC n'est pas vérifié** (Dakar Immo, « Non vérifiée », dossier à compléter) : même refus 422 qu'en § 1. La page porte ainsi **deux** « Vérifier » : celui de la bande (agence) et celui du panneau KYC (dossier), qui font la même chose quand ils réussissent. |
| P2 | KYC | **Deux surfaces de décision KYC qui ne se ressemblent pas.** Ici, `KycReviewPanel` (« Vérifier » en contour, motif en champ libre, résultat en toast) ; dans la file, `KycDecisionPanel` (« Vérifier » plein, motif étiqueté, erreur dans le panneau, gestion d'une décision prise ailleurs : `staleDecision`). Même décision, deux formes, deux comportements d'erreur. |
| P2 | équipe | **Les rôles sont des codes** : « agent customer », « agency_admin customer » (`<Badge>{role}</Badge>`, `agency-detail.tsx:567` ; `agencies_1_tab_team-support-bureau.png`). Un membre ne mène pas à sa fiche, alors que le support vient ici pour ça. |
| P2 | onglets | **« Transactions » répète la santé** : les trois chiffres (nombre et revenu 30 j, dernier paiement) sont déjà dans les tuiles du dessus. Il manque en revanche ce qui servirait : **paiements et reversements** de l'agence, **crédits**, **mise en avant**, **historique** (inscription, KYC, passages, suspensions, changements de plan : `activity_log` les porte déjà). |
| P2 | en-tête | **Ni contact ni responsable.** Pas d'e-mail, de téléphone, ni le nom de l'administrateur de l'agence : pour appeler une agence suspendue, il faut aller dans Équipe et deviner qui est l'admin parmi 21. Pas de NINEA / RCCM, alors que l'agence en est la seule source (ADR-0104 § 1). |
| P3 | libellés | « Agence cross-tenant », « Transactions 30J », « Revenu 30J », « Portefeuille » (onglet « Biens »), « Dévérifier ». `<title>` « Détail agence » au lieu du nom. |

**Proposition — bureau**

```
┌ ← Agences ───────────────────────────────────────────────────────────────────────────────┐
│ [DI] Dakar Immo · Dakar          ● Active  ⚠ KYC expiré le 24 juin 2020     [Profil public] [⋯] │
│      Pro · 3 % · renouvelé le 14 déc. │ Admin : Moussa Diop · 77 214 24 58 · contact@dakarimmo.sn│
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ ⚠ À décider : le KYC n'est pas vérifié — l'agence ne peut pas recevoir de reversement. [Examiner] │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ Aperçu · KYC · Abonnement · Équipe (21) · Biens (214) · Argent · Historique                │
│ (Aperçu : santé 6 chiffres, derniers événements, passage en cours)                        │
└──────────────────────────────────────────────────────────────────────────────────────────┘
 ⋯ = Suspendre / Lever la suspension (super-admin) — plus de bande sombre
```

- Onglet par défaut **« Aperçu »**, ouvert à tous les niveaux ; **les onglets que le niveau ne peut
  pas lire ne sont pas rendus** (`viewer` : Aperçu · Abonnement en lecture · Biens · Historique).
- **Une bande « À décider »** quand quelque chose attend Takussan (KYC soumis, passage en cours,
  échéance KYC sous 30 jours) : elle remplace la bande de modération.
- **Suspendre** rejoint le menu « ⋯ » de l'en-tête ; **Vérifier / Dévérifier** disparaissent
  (décision 1).
- **Abonnement** : lecture pour tous ; « Modifier les dérogations », « Changer de plan » et
  « Clore » au `super_admin`, **chacun avec un récapitulatif** (« Pro → Standard : la commission passe
  de 3 % à 5 %, le quota de 100 à 40 biens ; 52 biens actifs dépassent ») ; « Clore » demande la
  phrase et un motif, comme Suspendre.
- **Équipe** en table (nom → fiche, rôle traduit, dernière connexion, 2FA) ; **Historique** : la
  frise de l'agence.

**Proposition — téléphone** *(lisible)* : en-tête compact, bande « À décider » avec son bouton,
onglets en ruban, Aperçu en liste ; pas d'édition d'abonnement au téléphone.

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — En-tête de décision + onglets filtrés** *(recommandée)* | En-tête avec KYC, plan et contact ; bande « À décider » ; 7 onglets dont Aperçu et Historique ; menu « ⋯ » pour suspendre | La décision qui attend est en haut ; aucun onglet refusé ; un seul « Vérifier » | Demande à l'API le contact de l'admin, l'historique de l'agence, les montants Argent |
| **B — Colonne de résumé à droite** | Onglets à gauche (2/3), colonne fixe à droite : KYC, plan, contact, actions | Le résumé reste visible quand on change d'onglet | Moins de place pour les tables d'équipe et de biens |
| **C — Fiche en une page** | Sections empilées (aperçu, KYC, abonnement, équipe, biens, historique) avec sommaire collant | Tout se lit d'un défilement ; impression facile | Longue (≥ 4 écrans) ; charge tout d'un coup |

**Recommandation : A** (décision 2 pour l'onglet par défaut).

---

## 3. Passages en agence — `/super-admin/agency-upgrade-requests` et `/[id]`

Code : `agency-upgrade-requests/page.tsx` (335), `agency-upgrade-requests/[id]/page.tsx` (396),
`components/super-admin/ReviewActionsModal.tsx`, `components/kyc/SharedIdentifiersNotice.tsx`,
`components/files/PdfViewer.tsx`. API : `AgencyUpgradeRequestController` (`index`, `show`, `approve`,
`reject`, `pendingCount`), sans geste (`super_admin` seul). Décisions : TCK-268, TCK-601, TCK-1003,
TCK-1744, ADR-0104 (§ 4 « RCCM », § 6 l'approbation pose l'abonnement Pro, TCK-2681).

**Rôle business.** Un particulier ou un petit bailleur demande à devenir **agence professionnelle** :
c'est un abonnement Pro qui commence, une agence qui recrute des agents (« 8 agents prévus »). Une
demande qui attend 21 jours, c'est un client qui doute.

**Fonctions existantes : à garder**

*Liste*

- H1 « Demandes d'upgrade », sous-titre « Revue des demandes individual → standard. Triées de la plus
  récente à la plus ancienne. » ; pastille de file dans la colonne (« 1 »).
- *Filtres* : **statut dans l'URL** (Tous, En attente, Approuvée, Rejetée, Révoquée ; l'accueil lie
  `?status=pending`), soumise depuis / jusqu'au ; compte de résultats.
- *Table* « Demandes d'upgrade d'agence » : **Agence** (nom ou raison sociale, lien vers la demande,
  « #4 · 8 agents prévus »), **Soumis par** (nom et e-mail, sinon « User #id »), **Date**, **Statut**
  (En attente ocre, Approuvée vert, Rejetée rouge, Révoquée neutre), **Délai** (« 21 jours »),
  **Examiner**. Le lien vers la demande porte la requête de la liste (TCK-1744). Pagination (20).
- États : squelette, erreur « Impossible de charger les demandes pour le moment. », vide.

*Demande*

- « ← Retour aux demandes » ; H1 « Demande #1 », « Soumise le … », pastille de statut.
- **Récap demande** : raison sociale, adresse fiscale, RC, NINEA, RIB pro, agents prévus ; **avis
  d'identifiants partagés** (NINEA ou RIB déjà portés par une autre agence : un signal, pas un refus,
  TCK-601) ; **Statuts juridiques (n)** en visionneuse PDF intégrée, ou « Aucun document attaché. ».
- **Historique agence** : type actuel (Compte individuel), créée le, biens publiés, autres demandes ;
  « Ouvrir la fiche agence ».
- **Décision** (en attente) : si le KYC n'est pas vérifié, **avertissement** « Le dossier KYC de
  l'agence n'est pas vérifié : la demande ne peut pas être approuvée tant qu'il ne l'est pas. Sans lui,
  la plateforme ne pourrait plus reverser… » et lien « Ouvrir l'agence et son dossier KYC » ;
  « Approuver » (désactivé sans KYC, TCK-1003) et « Rejeter ». **Modale** : commentaire facultatif
  (approuver) ou motif d'au moins 5 caractères (rejeter), compteur « n / 2000 », « Confirmer… » ;
  toasts ; la pastille de la colonne est invalidée.
- **Décision** (tranchée) : statut, décidée le, par, commentaire.

**Ce que voit chaque niveau** : `super_admin` seul. Le `viewer` et le `support` n'ont pas l'entrée de
colonne ; par URL, la page se rend (titre, filtres), puis **« Impossible de charger les demandes pour
le moment. »** (`agency-upgrade-requests-viewer-bureau.png`) : un refus lu comme une panne.

**Ce qui marche**

- Le blocage par le KYC est **expliqué** avec sa raison métier (le reversement), et mène au dossier.
- Le signal d'identifiants partagés : un doublon de NINEA se voit avant d'approuver.
- La liste dit le **délai** : une demande de 21 jours ne passe pas inaperçue.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | parcours | **On découvre au bout de la page que la décision est impossible.** La liste ne dit pas l'état du KYC ; la demande l'annonce dans le dernier bloc, sous les pièces. Le super-admin doit alors ouvrir la fiche d'agence (onglet KYC), y trouver un dossier « À compléter » qu'il ne peut **pas** instruire (seul un dossier soumis l'est), et revenir. Rien ne propose de **relancer l'agence** pour qu'elle dépose son KYC : la demande reste « En attente » sans issue visible, son délai grossit (21 jours relevés). |
| P2 | demande | **On ne sait pas qui demande.** Le détail n'affiche pas le demandeur (seule la liste le fait), et la liste dit **« User #50 »** : l'API ne charge ni `submitter` ni `agency` dans l'index (`index` rend `submitted_by: 50`, relevé), le front retombe sur `userFallback`. Le H1 « Demande #1 » ne nomme ni l'agence ni la personne. |
| P2 | approbation | **La modale d'approbation ne dit pas ce qu'elle déclenche.** « L'agence passera en mode professionnel. Cette action est définitive. » ; or l'approbation **pose l'abonnement Pro** (ADR-0104 § 6, TCK-2681) : ni le plan, ni son prix en F CFA, ni la date de début ne sont dits à celui qui approuve. |
| P2 | demande | **La décision est sous les pièces.** Chaque statut juridique s'ouvre en visionneuse pleine hauteur au-dessus de « Décision » ; au téléphone, la décision est à plus de trois écrans (`agency-upgrade-requests_1-super-tel.png`). |
| P2 | liste | **« Délai » compte encore pour une demande tranchée** (il mesure depuis la soumission, quel que soit le statut, `elapsedDaysSince`) ; le filtre par défaut est « Tous », pas « En attente », depuis la colonne. |
| P3 | libellés | « Demandes d'upgrade », « individual → standard » (valeurs d'énumération à l'écran), « #4 » (identifiant d'agence), **« RC »** alors qu'ADR-0104 § 4 fixe « RCCM » comme seul mot, « Récap demande », « Historique agence ». `<title>` générique. |

**Proposition — bureau** *(une file et une demande, sur le modèle de la file KYC)*

- **Liste = file** : par défaut « À décider », triée par ancienneté, colonnes **Demandeur** (nom, ville)
  · Raison sociale · **KYC** (Vérifié ✓ / À compléter / Soumis) · Agents prévus · Attend depuis ·
  action **« Examiner »** ou **« Relancer pour le KYC »**.
- **Demande en deux colonnes** : à gauche, demandeur (nom, téléphone, e-mail, compte → fiche), la
  raison sociale et les numéros (RCCM, NINEA, RIB masqués avec « afficher ») ; les pièces en
  vignettes qui s'ouvrent en visionneuse ; à droite, **colonne de décision collante** : conditions
  (KYC ✓/✗, identifiants partagés, pièces), ce que l'approbation déclenche (« Abonnement Pro ·
  25 000 F CFA/mois · dès l'approbation »), Approuver / Rejeter.
- Libellés : « Passages en agence », « Demande de Fatou Sow — Keur Fatou Immobilier ».

**Proposition — téléphone** *(lisible)* : la demande en une colonne, la décision en barre collante en
bas (« Approuver » / « Rejeter »), désactivée avec sa raison quand le KYC manque.

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — File + demande à colonne de décision** *(recommandée)* | Liste « À décider » avec colonne KYC ; demande en 2 colonnes, décision collante avec conditions et conséquence | On sait avant d'ouvrir si l'on peut décider ; la décision est toujours visible | Demande à l'API le demandeur et l'état KYC dans la liste, le plan et son prix dans la demande |
| **B — Instruite dans la file, comme le KYC** | Table à gauche, panneau de décision à droite sans changer de page | Un geste de moins ; même forme que la file KYC | Les pièces PDF tiennent mal dans un panneau de 360 px |
| **C — Fusion dans la fiche d'agence** | Plus de page « Passages » : un onglet « Passage » et la bande « À décider » de la fiche | Une seule page par agence | Perd la file (« combien attendent ? ») ; la pastille de la colonne n'a plus de cible |

**Recommandation : A** ; **B** si le porteur veut une seule forme pour toutes les files de décision
de la famille (décision 3).

---

## 4. KYC — `/super-admin/kyc`

Code : `kyc/page.tsx` (214), `components/admin/super/kyc-queue.tsx` (444 : `KycQueueTable`,
`KycDecisionPanel`, `KycEcheance`), `lib/queries/super-admin-coque.ts` (`requeteFileKyc`, statut
`submitted` par défaut). API : `KycController` (`index`, `show`, `verify`, `reject`), sans geste ;
`KycWorkflowService`, `KycExpiryService` ; ADR-0044 § 5 (échéance du KYC), TCK-1024 (liens signés de
15 min), TCK-601.

**Rôle business.** Le **geste urgent** de la famille (décision 2 du porteur) : une agence qui a
déposé ses pièces attend Takussan pour publier et être reversée. Chaque jour d'attente est un jour
sans annonces ni abonnement. Le super-admin doit pouvoir le faire **au téléphone**, le soir, depuis
l'alerte « un KYC attend depuis 3 jours ».

**Fonctions existantes : à garder**

- H1 « File KYC », sous-titre « Instruire les dossiers d'agence sans quitter la file. ».
- Deux tuiles côte à côte même au téléphone : **« À instruire »** (compte des dossiers soumis, partagé
  avec l'accueil et la colonne) et **« Dossiers {statut} »** (compte du filtre).
- **Statut dans l'URL** (`filter[status]`, défaut « Soumis » ; À compléter, Soumis, Vérifié, Rejeté)
  et page.
- *Table* « Dossiers KYC d'agence, du plus ancien au plus récent » : Agence (nom, « Dossier #1 »,
  repli « Agence supprimée (#id) »), Statut, **Pièces** (« 3/3 », pastille « Expirée », « Échue le
  24 juin 2020 — à renouveler »), Soumis le, **Instruire** ; ligne sélectionnée marquée.
- *Panneau de décision* (360 px à droite dès `xl`, sous la table avant) : « Choisissez un dossier
  dans la file pour l'instruire. » ; agence, dossier, statut, **échéance du dossier** ; **pièces
  requises** une à une avec leur échéance propre et « Ouvrir » (lien signé, nouvel onglet) ou
  « Manquante » ; avis d'identifiants partagés ; motif précédent ; **« Motif de rejet »** (5
  caractères au moins pour rejeter) ; **« Vérifier »** et **« Rejeter »** si le dossier est soumis,
  sinon « Seul un dossier soumis peut être instruit. » ; refus traduits (« Ce dossier n'est plus à
  instruire : sa décision vient d'être prise ailleurs. La file a été rafraîchie. », « Une pièce
  obligatoire manque… ») ; changer de dossier **vide le motif** (garde de test).
- Liens signés rafraîchis avant expiration (TCK-1024) ; états : squelette, erreur avec
  « Réessayer », vide « Rien à instruire · Aucun dossier dans cet état. Changez de statut… ».

**Ce que voit chaque niveau** : `super_admin` seul. Par URL, `viewer` et `support` voient les deux
tuiles à **0**, le filtre, puis « Accès réservé aux super-administrateurs. » et **« Réessayer »**
(`kyc-viewer-bureau.png`, `kyc-support-bureau.png`) : réessayer un refus ne sert à rien, et les
tuiles à 0 affirment une file vide.

**Ce qui marche**

- **Instruire sans quitter la file** est la bonne idée : la file et la décision côte à côte.
- L'**échéance** est partout (dossier, pièce) : un dossier expiré se voit (« Échue le … — à
  renouveler »).
- Les refus concurrents sont traduits et la file se rafraîchit d'elle-même.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | téléphone | **Le geste urgent n'est pas conçu pour le téléphone.** La table garde ses 5 colonnes dans 342 px : la colonne « Instruire » est **hors écran**, à atteindre par défilement horizontal dans la boîte ; chaque ligne fait ~280 px parce que l'échéance se replie sur 5 lignes (`kyc_filter…pending-super-tel.png`). Après « Instruire », le panneau de décision s'ouvre **sous** la table, sans défilement vers lui. Les pièces s'ouvrent dans un **nouvel onglet** (lien signé de 15 min) : au téléphone, on quitte la console pour chaque pièce, et on revient sans repère. |
| P2 | décision | **« Vérifier » part au premier clic**, sans récapitulatif, alors que l'effet est large : l'agence passe **Active et vérifiée** (`KycWorkflowService.php:232-236`), donc publie et devient éligible aux reversements. Le rejet, lui, exige un motif. Le champ « Motif de rejet » est affiché **avant** le choix, au-dessus des deux boutons, et se lit comme obligatoire pour vérifier aussi. |
| P2 | pièces | **On ne voit pas les pièces dans la console.** Comparer le nom du gérant sur la CNI et sur le RCCM demande d'ouvrir deux onglets ; rien n'est montré côte à côte, aucune vignette. |
| P2 | file | **La file ne dit pas l'attente** : « Soumis le 8 nov. 2017 » (une date), pas « attend depuis 3 j » ; pas de mise en évidence au-delà d'un délai. Les dossiers **qui vont expirer** (pièce échue sous 30 jours, ADR-0044 § 5) ne forment pas de file : ils ne se trouvent qu'en changeant de statut. |
| P2 | `viewer`, `support` | Par URL : tuiles à 0, refus en rouge avec « Réessayer » (voir plus haut). La page ne lit pas le niveau. |
| P3 | page | `<title>` générique ; « File KYC » (sigle seul) ; « 3/3 » sans dire « pièces ». |

**Proposition — bureau** : la file et la décision côte à côte, gardées, avec : colonne **« Attend
depuis »** (en ocre au-delà de 48 h), onglets de file **« À instruire (1) · Expirent sous 30 j (2) ·
À compléter (3) · Décidés »** ; dans le panneau, les **pièces en vignettes** et une **visionneuse
intégrée** (2 pièces côte à côte), puis deux gestes distincts : **« Vérifier »** ouvre un
récapitulatif d'une ligne (« Keur Immo Mbour deviendra vérifiée et pourra publier et être
reversée. ») ; **« Rejeter »** déplie le motif (avec motifs fréquents en jetons : « Pièce illisible »,
« Nom différent du RCCM », « Pièce expirée »).

**Proposition — téléphone** *(geste urgent, conçu)*

```
┌──────────────────────────────────┐        ┌──────────────────────────────────┐
│ KYC                       🔍  ⋯  │        │ ←  Keur Immo Mbour               │
├──────────────────────────────────┤        ├──────────────────────────────────┤
│ À instruire · Expirent · Décidés │        │ Soumis il y a 3 j · Mbour        │
│                                  │        │ ⚠ NINEA déjà porté par 1 agence  │
│ Keur Immo Mbour              ›   │        │                                  │
│ 3/3 pièces · attend depuis 3 j   │  ───▶  │ [CNI ▣] [RCCM ▣] [NINEA ▣]       │ vignettes,
│ Teranga Résidences           ›   │        │  Échue le 12 mars 2027           │ visionneuse
│ 2/3 pièces · attend depuis 5 h   │        │                                  │ plein écran
│                                  │        │                                  │
├──────────────────────────────────┤        ├──────────────────────────────────┤
│ Accueil Modération KYC Santé Menu│        │ [ Rejeter ]      [ Vérifier ]    │ barre collante
└──────────────────────────────────┘        └──────────────────────────────────┘
```

**Approches de maquette** *(bureau 1440 et téléphone 390 pour toutes : geste urgent)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — File + panneau, pièces intégrées** *(recommandée)* | Bureau : table et panneau de décision (vignettes, visionneuse, récapitulatif de « Vérifier ») ; téléphone : liste de dossiers → écran du dossier, pièces en vignettes, barre « Rejeter / Vérifier » | Garde ce qui marche ; décider sans quitter la console, au téléphone aussi | Demande au front une visionneuse d'image et de PDF intégrée aux liens signés |
| **B — Le dossier en pleine page** | La file en liste ; chaque dossier ouvre une page (pièces en grand à gauche, conditions et décision à droite) | Pièces lisibles en grand ; adresse partageable par dossier | Un aller-retour par dossier au bureau ; perd « sans quitter la file » |
| **C — Revue en séquence** | « Commencer la revue (3) » : un dossier à la fois en plein écran, « Vérifier » ou « Rejeter » passe au suivant | Le plus rapide pour vider une file | Mal adapté à un dossier qui demande d'aller voir l'agence ; surdimensionné à 1-3 dossiers |

**Recommandation : A.** États à montrer : file vide (« Rien à instruire · 2 dossiers expirent sous
30 jours ›»), dossier incomplet (« Manquante »), décision prise ailleurs, identifiants partagés,
niveau restreint (la page n'est pas dans le rail du `support` ni du `viewer`).

---

## 5. Utilisateurs — `/super-admin/users`

Code : `users/page.tsx` (539), `components/admin/super/AgencyCombobox.tsx`,
`ImpersonationStartDialog.tsx`, `hooks/useImpersonation.ts`. API : `UserDetailController::index`
(`platform.users.view`, `support` et au-dessus), `UserImpersonationController::start`
(`super_admin`), `ImpersonationService`. Décisions : TCK-600, ADR-0055.

**Rôle business.** L'outil premier du **support** : retrouver une personne à partir de ce qu'elle dit
au téléphone (nom, numéro, e-mail), comprendre son état (bloquée, sans double authentification,
jamais connectée), et ouvrir sa fiche. Pour le super-admin, c'est aussi la porte de l'impersonation.

**Fonctions existantes : à garder**

- H1 « Utilisateurs », sous-titre « Recherche cross-tenant et impersonation pour le support. ».
- *Filtres, tous dans l'URL* : recherche « Nom, email, ID, téléphone » (différée), **rôle** (Tous,
  Super-admin, Admin agence, Agent, Propriétaire, Locataire, Prestataire), **agence** (liste à
  recherche), **statut** (Actif, Bloqué, Inactif), **e-mail vérifié**, **2FA** ; compte « 179
  résultats » ; « Réinitialiser ».
- *Table* « Utilisateurs de la plateforme, toutes agences confondues » : Utilisateur (initiales,
  nom, e-mail · téléphone), Rôles (pastilles traduites), Agences, Statut, Sécurité (« Email : vérifié
  / 2FA : activée »), Dernière connexion, **« Ouvrir »**, **« Impersonifier »** (`super_admin` seul).
- *Impersonation* : dialogue « Impersonifier {nom} » — « Vous verrez Takussan exactement comme cette
  personne, en lecture seule, pendant 15 minutes au plus… la personne en sera informée à la fin. » ;
  **motif** (10 caractères au moins, « conservé et communiqué à la personne ») ; phrase
  **« CONSULTER »** ; « Ouvrir la session de lecture » → `/app`.
- États : squelette, erreur (message de l'API), vide, pagination (20).

**Ce que voit chaque niveau** : `super_admin` tout ; `support` la même table **sans** « Impersonifier »
(`users-support-bureau.png`) ; `viewer` n'a pas l'entrée (et la page, par URL, refuse : relevé en
famille 08).

**Ce qui marche**

- Tous les filtres sont dans l'URL : une recherche se partage entre deux chargés de support.
- La recherche lit nom, e-mail, identifiant **et téléphone** : le cas réel du support.
- Le dialogue d'impersonation dit tout ce qu'il faut (durée, lecture seule, personne prévenue,
  motif conservé).

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | impersonation | **« Impersonifier » est offert sur chaque ligne, y compris où l'API refusera.** Trois des cinq premières lignes sont des opérateurs (Support Audit, Viewer Audit, Super Admin), et la ligne du super-admin connecté le porte aussi : `ImpersonationService.php:46-48` refuse `target_self`, `target_operator`, `target_inactive` **après** le motif et « CONSULTER » retapés. Rien ne filtre la ligne. Et le geste le plus sensible de la console est à un clic de la liste, à côté d'« Ouvrir », sur 179 personnes. |
| P2 | table | **La colonne « Rôles » est vide pour la plupart des lignes** (`users-super-bureau.png` : « — » sur 11 des 12 premières) : un client ou un locataire sans profil d'agence n'a pas de rôle, un opérateur non plus (son niveau n'est pas un rôle). Le support ne distingue pas un locataire d'un opérateur. La colonne « Agences » est vide de même. |
| P2 | table | **Ce qu'il faut au support n'est pas en colonne** : « bloqué jusqu'à … » (verrou), numéro vérifié ou non (le cas « je ne reçois pas mon code »), date d'inscription. « Sécurité » empile deux lignes de texte (« Email : vérifié / 2FA : activée ») au lieu de deux pictogrammes. |
| P3 | libellés | **« Impersonifier »** n'est pas français (« Consulter en tant que … ») ; « cross-tenant », « Email », « 2FA ». `<title>` générique. |

**Proposition — bureau** : la recherche **en tête et seule au premier regard** (« Nom, téléphone,
e-mail ou référence de bail »), les filtres en jetons dessous ; table de 40 px : Personne (nom,
téléphone, e-mail) · **Qui** (une étiquette : Locataire chez Dakar Immo, Agent · Thiès Properties,
Opérateur · Support, Client) · État (Actif, Bloqué, Verrouillé jusqu'à 14:30) · Sécurité (2
pictogrammes : e-mail, téléphone, 2FA) · Dernière connexion · « Ouvrir ». **L'impersonation quitte
la liste** pour la fiche (§ 6), où elle n'est proposée que si la personne peut être consultée.

**Proposition — téléphone** *(lisible)* : la recherche, puis une liste de 64 px (nom, étiquette,
état) ; « Recherche » est déjà un onglet du `support` (décision 9).

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Recherche d'abord, table d'état** *(recommandée)* | Grand champ, jetons de filtre, table avec « Qui » et pictogrammes ; pas d'impersonation dans la liste | Le geste du support en premier ; on reconnaît une personne d'un coup d'œil | Demande à l'API une étiquette « qui » (profils, niveau d'opérateur) dans la liste |
| **B — Liste et fiche côte à côte** | Table étroite à gauche, fiche résumée à droite (état, gestes de support) | Le support enchaîne les appels sans changer de page | Duplique la fiche ; panneau étroit pour l'activité |
| **C — Table actuelle, corrigée** | Mêmes colonnes ; « Rôles » remplacé par « Qui » ; impersonation filtrée | Changement minimal | Garde l'impersonation dans la liste |

**Recommandation : A.**

---

## 6. Fiche d'utilisateur — `/super-admin/users/[id]`

Code : `users/[id]/page.tsx` (22), `components/admin/super/user-detail.tsx` (611 : `UserDetailHeader`,
`UserSupportActionsMenu`, `DataExportReasonDialog`, `UserProfilesSection`, `UserSessionsTable`,
`UserActivityTimeline`, `SupportReasonDialog`), `UserLifecycleActions.tsx`. API : `UserDetailController`
(`show`, `sessions`, `activity` : `platform.users.view`), `UserSupportController` (`platform.users.support`),
`UserLifecycleController` (bloquer/réactiver `platform.users.block`, effacer `super_admin`),
`DataExportController`. Décisions : TCK-600, TCK-1203 (preuve de double facteur), TCK-1775.

**Rôle business.** Le support y **résout** : « Awa Ndiaye ne reçoit pas son code », « Moussa a été
bloqué après trop d'essais », « l'agent ne voit plus son agence ». Le super-admin y efface un compte,
exporte des données (demande de droits) et ouvre une session de lecture. Chaque minute passée à
chercher l'information ailleurs est une minute d'appel.

**Fonctions existantes : à garder**

- `<title>` « Détail utilisateur ».
- *En-tête* : surtitre « Utilisateur cross-tenant », **nom** (H1), e-mail ; pastilles statut, **rôles
  avec leur agence** (« Admin agence · agence 1 »), « 2FA active », **« Verrouillé jusqu'à … »**
  (TCK-1775), « Doit reconfigurer sa 2FA ».
- *Gestes de cycle de vie* (`UserLifecycleActions`) : **Bloquer** ou **Réactiver** (`support` et
  au-dessus), **Effacer le compte** (`super_admin`) ; motif, phrase (BLOQUER, REACTIVER, EFFACER),
  **preuve de double facteur** (TCK-1203) ; un effacement refusé liste les obligations ouvertes ;
  toast « effacement planifié le … ».
- *Gestes de support* : **Forcer reset password**, **Débloquer** (seulement si verrouillé),
  **Réinitialiser 2FA**, **Révoquer sessions** (motif ; `support` et au-dessus) ; **Export RGPD**
  (`super_admin`, motif dans une liste : support, demande légale, demande de la personne, autre).
- *Profils & agences* : profils d'agent et de bailleur avec agence, statut, « Agence » →
  `/agencies/{id}?tab=team` ; prestataire en pastille.
- *Activité* : journal de la personne (libellé traduit, date, « via l'impersonation de … »), « Voir
  dans l'audit » → `/audit?filter[causer_id]=…`.
- *Sessions actives* : appareil, dernière activité, expiration, **« Révoquer »** une session
  (`support`), confirmation.
- États : squelettes ; `ErreurDeLecture` avec « Réessayer » ; pour le `viewer`, « Votre profil actif
  ne permet pas d'ouvrir ce contenu. » (`users_2-viewer-bureau.png`).

**Ce que voit chaque niveau**

| Niveau | Gestes visibles |
|---|---|
| `super_admin` | Bloquer, Effacer le compte, Forcer reset password, Réinitialiser 2FA, Révoquer sessions, Export RGPD (7 boutons, `users_2-super-bureau.png`) |
| `support` | Bloquer, Forcer reset password, Réinitialiser 2FA, Révoquer sessions (`users_3-support-bureau.png`) ; « Voir dans l'audit » mène à une page `super_admin` |
| `viewer` | la page refuse (« Votre profil actif ne permet pas… ») |

**Ce qui marche**

- Les gestes sont **filtrés par niveau** et par état (« Débloquer » n'apparaît que sur un compte
  verrouillé), chacun avec motif, et les gestes graves avec phrase et preuve de double facteur.
- Les sessions se révoquent une à une : le bon geste pour « j'ai perdu mon téléphone ».

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P1 | profils | **Un administrateur d'agence n'a « Aucun profil agence ».** `UserProfilesSection` ne lit que `profiles.agent` et `profiles.owner` (`user-detail.tsx:373-376`) ; l'API ne rend d'ailleurs pas de profil d'admin (`profiles: {agent:[], owner:[], service_provider:null}` pour `admin@dakarimmo.sn`). L'en-tête dit pourtant « Admin agence · agence 1 » (`users_2-super-bureau.png`). Le support qui appelle pour un admin d'agence ne peut pas rejoindre l'agence depuis la personne, et lit une contradiction. « agence 1 » est un identifiant, pas un nom. |
| P2 | en-tête | **Ce que le support demande d'abord n'est pas affiché.** L'API rend téléphone, téléphone vérifié, e-mail vérifié, dernière connexion, date d'inscription, langue (`GET admin/users/2`, relevé) ; la fiche n'affiche que l'e-mail. « Elle ne reçoit pas son code » se diagnostique avec le numéro et sa vérification : il faut retourner à la liste. |
| P2 | gestes | **Sept boutons de même poids, dont six rouges ou à bord rouge**, en deux rangées non nommées (`users_2-super-bureau.png`) : on ne distingue pas un geste de dépannage (réinitialiser la 2FA) d'un geste définitif (effacer). « Forcer reset password », « Réinitialiser 2FA », « Révoquer sessions », **« Export RGPD »** (règlement européen ; Takussan relève de la loi n° 2008-12 et de la CDP, ADR-0044) : anglicismes et sigles. |
| P2 | impersonation | **L'impersonation n'est pas sur la fiche** : elle ne s'ouvre que depuis la liste (`ImpersonationStartDialog` n'est monté que par `users/page.tsx`), alors que « Quitter » la session **ramène à la fiche** (famille 08, § 1). Le geste et son retour ne sont pas au même endroit. |
| P2 | activité | **L'activité mêle ce que la personne a fait et ce qu'on a fait d'elle.** Les trois premières lignes sont « Données personnelles consultées » : **nos propres consultations** de la fiche pendant l'audit (journal `PersonalDataAccess`, ADR-0044 § 4). Les autres disent « Modification », « Création », sans objet ni auteur. Pour le `support`, « Voir dans l'audit » mène à `/audit`, réservé au `super_admin` (refus 403 relevé). |
| P2 | liens | **La fiche n'ouvre sur rien d'autre** : ni ses demandes de droits, ni ses exports, ni sa demande d'effacement, ni ses baux ou réservations ; le support doit tout chercher ailleurs. |
| P3 | libellés | « Utilisateur cross-tenant » ; `<title>` « Détail utilisateur » au lieu du nom ; « Votre profil actif » (vocabulaire de l'agence, glossaire) dans un refus d'opérateur. |

**Proposition — bureau**

```
┌ ← Utilisateurs ──────────────────────────────────────────────────────────────────────────┐
│ (AN) Awa Ndiaye                ● Active   🔒 Verrouillée jusqu'à 14:30      [Débloquer] [⋯] │
│ Locataire chez Dakar Immo · Admin de Keur Awa Immo                                        │
│ 77 412 33 21 ✓ · awa.ndiaye@gmail.com ✓ · 2FA ✗ · inscrite le 3 mars 2025 · vue hier 18:22 │
├───────────────────────────────────────────────┬──────────────────────────────────────────┤
│ Dépannage                                     │ Sessions (2)                              │
│ [Renvoyer l'accès] [Réinitialiser la 2FA]     │ iPhone · Dakar · il y a 2 h   [Fermer]   │
│ [Fermer toutes les sessions]                  │ Chrome · Thiès · hier         [Fermer]   │
├───────────────────────────────────────────────┤                                          │
│ Ce qu'elle a fait · Ce qu'on a fait d'elle    │ Rattachements                             │
│ 13:40 Connexion refusée (code erroné ×5)      │ Dakar Immo · Locataire · bail B-2024-031 ›│
│ 13:41 Compte verrouillé 15 min                │ Keur Awa Immo · Admin                    ›│
└───────────────────────────────────────────────┴──────────────────────────────────────────┘
 ⋯ (super-admin) : Consulter en tant qu'Awa · Exporter ses données · Bloquer · Effacer le compte
```

- **En-tête d'état** : qui (étiquettes avec noms d'agence), contact avec vérification, 2FA, dates.
- **« Dépannage »** (gestes réversibles, contour) distinct du **menu « ⋯ »** (gestes graves ou
  sensibles : consulter en tant que, exporter, bloquer, effacer), filtré par niveau ; la consultation
  « en tant que » n'est offerte que si la personne est active et n'est pas un opérateur.
- **Activité en deux onglets** : « Ce qu'elle a fait » et « Consultations et gestes de l'équipe ».
- **Rattachements** : tous les profils (admin compris), avec bail, demandes de droits, exports.

**Proposition — téléphone** *(lisible)* : l'en-tête d'état, « Dépannage » en liste de boutons
pleine largeur, sessions, activité ; menu « ⋯ » en feuille.

**Approches de maquette** *(bureau 1440 ; téléphone 390 pour A)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Fiche de dépannage** *(recommandée)* | En-tête d'état complet ; « Dépannage » séparé du menu des gestes graves ; activité en deux onglets ; rattachements | Le diagnostic du support tient dans le premier écran ; les gestes graves s'éloignent | Demande à l'API le profil d'admin, les rattachements (baux, demandes de droits) et une activité séparée |
| **B — Fiche à onglets** | En-tête ; onglets Aperçu · Sécurité (sessions, 2FA) · Activité · Rattachements · Données (exports, droits) | Range beaucoup de choses ; chaque onglet a sa place | Le diagnostic demande de changer d'onglet |
| **C — Parcours par symptôme** | « Que se passe-t-il ? » : jetons « Ne reçoit pas son code », « Bloqué », « Ne voit pas son agence » qui déplient le diagnostic et le geste | Guide un support débutant | Ne couvre que les cas prévus ; à tenir à jour |

**Recommandation : A** ; C peut devenir une aide dans le bloc « Dépannage » plus tard.

---

## 7. Opérateurs — `/super-admin/super-admins`

Code : `super-admins/page.tsx` (436 : `SuperAdminsCooptationPage`, `RevokeOperatorButton`,
`InvitationRow`, `TwoFactorBadge`), `components/super-admin/InviteSuperAdminModal.tsx`. API :
`SuperAdminInvitationController` (`index`, `store`, `resend`, `revoke`, `revokeOperator`), sans geste ;
`SuperAdminCooptationService` (garde `platform.last_super_admin`). Décisions : TCK-264, TCK-367,
TCK-600, ADR-0047 (§ 4 la cooptation, § 5 le retrait, « changer le niveau = retirer puis recoopter,
hors périmètre »).

**Rôle business.** Qui a les clés de la plateforme. Une page rare mais critique : coopter un chargé de
support, retirer un associé qui part, voir qui n'a pas sa double authentification.

**Fonctions existantes : à garder**

- H1 « Super-admins », sous-titre « Cooptation entre pairs : invitez un nouveau super-admin avec
  activation 2FA obligatoire. », bouton **« Inviter un super-admin »**.
- *Actifs (n)* : cartes (initiales, nom, e-mail, « Dernière connexion le … » ou « Jamais connecté »),
  pastille de **niveau** (Super-admin, Support, Lecture), pastille 2FA (« Actif », « Actif (2FA
  off) », « En attente 2FA »), **« Retirer »** (motif, phrase « RETIRER », preuve de double facteur ;
  refus « dernier super-admin »).
- *Invitations en attente (n)* : e-mail, invitée le, expire / expirée le (rouge), pastille Invité ou
  Expirée, **« Relancer »** (sans confirmation, additive) et **« Annuler l'invitation »**
  (confirmation : « Le lien envoyé à … cessera immédiatement de fonctionner »).
- *Dialogue d'invitation* (« Coopter un super-admin ») : e-mail, prénom, nom, **niveau** en trois
  choix avec leur aide (`operatorLevels.*.hint`), **« Lecture » par défaut** (le moindre droit) ;
  preuve de double facteur ; toast.
- États : squelette, erreur avec « Réessayer », vides par section.

**Ce que voit chaque niveau** : `super_admin` seul. Par URL, le `viewer` et le `support` voient
« Inviter un super-admin » puis « Impossible de charger la liste : Accès réservé aux
super-administrateurs. » et « Réessayer » (`super-admins-viewer-bureau.png`).

**Ce qui marche**

- Le moindre niveau par défaut, chaque niveau expliqué en une phrase : on ne donne pas trop par
  inadvertance.
- La garde du dernier super-admin, la preuve de double facteur, l'annulation confirmée.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | page | **La page dit « super-admin » pour trois niveaux.** Titre, colonne, bouton (« Inviter un super-admin »), dialogue (« Coopter un super-admin… avant l'attribution du **rôle** ») : on invite par défaut un **Lecture**. Sur 4 opérateurs actifs, 2 ne sont pas super-admins. |
| P2 | niveau | **Changer le niveau d'un opérateur est impossible, et la page ne le dit pas.** Pour faire d'un `support` un `super_admin`, il faut le retirer (motif, phrase, double facteur), puis le réinviter (ADR-0047 § 5, hors périmètre). |
| P2 | retrait | **« Retirer » est offert sur sa propre ligne** (Takussan SuperAdmin, connecté) : seule la garde du dernier super-admin protège (`SuperAdminCooptationService.php:269`) ; avec deux super-admins, on peut se retirer soi-même. |
| P2 | 2FA | **« Actif (2FA off) »** pour un opérateur (Super Admin, `super@demo.takussan.sn`) alors que la double authentification est exigée de tous les niveaux (TCK-589) : l'état est affiché sans explication ni geste (« Exiger la configuration »). |
| P3 | carte | Ni la date d'octroi, ni **qui l'a coopté** (`granted_by_id` existe), ni sa dernière action ; `<title>` générique ; « 2FA ». |

**Proposition — bureau** : page **« Opérateurs »**, bouton **« Inviter un opérateur »** ; une table de
40 px : Opérateur · **Niveau** (menu « Changer le niveau » qui enchaîne retrait et nouvelle
invitation, ou geste API dédié — décision 5) · Double authentification (Active / **À configurer** avec
« Relancer ») · Coopté par, le · Dernière connexion · « ⋯ » (Retirer, jamais sur sa ligne) ; les
invitations en attente au-dessus, comme une file ; un encart « Ce que chaque niveau peut faire »
(les trois aides).

**Proposition — téléphone** *(lisible)* : liste des opérateurs avec niveau et 2FA, sans geste.

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — Table des opérateurs** *(recommandée)* | Invitations en file, table avec niveau, 2FA, coopté par ; « Changer le niveau » ; encart des niveaux | Le vocabulaire juste ; tout se lit d'un coup | « Changer le niveau » demande un geste API ou un enchaînement en deux temps |
| **B — Par niveau** | Trois blocs (Super-admins · Support · Lecture), chacun avec sa phrase et ses membres | On voit la répartition des clés | Plus long ; changer de niveau = déplacer entre blocs |
| **C — Cartes actuelles corrigées** | Mêmes cartes, libellés « opérateur », retrait de soi masqué | Minimal | Ne résout pas le changement de niveau |

**Recommandation : A** (décision 5).

---

## 8. Demandes de droits — `/super-admin/privacy-requests`

Code : `privacy-requests/page.tsx` (25), `components/admin/super/PrivacyRequestsConsole.tsx` (504 :
table, `UpdatePrivacyRequestForm`), `CreatePrivacyRequestForm.tsx`, `PrivacyRequestChamps.tsx`,
`lib/queries/privacy-requests.ts`. API : `PrivacyRequestController` (`index`, `store`, `export`,
`update`), sans geste ; modèle `PrivacyRequest` (`due_at = received_at + 30 j`,
`config('privacy.rights_request_deadline_days')`). Décision : ADR-0044 § 4, TCK-601 (G).

**Rôle business.** **Une obligation légale** (loi n° 2008-12, CDP) : une personne demande l'accès,
la rectification, l'opposition, l'effacement ou la portabilité de ses données ; Takussan doit
répondre dans le délai (30 jours, valeur de travail à confirmer par le conseil, ADR-0044) et garder
la preuve. Une demande oubliée est un risque de sanction, et une confiance perdue.

**Fonctions existantes : à garder**

- `<title>` « Demandes de droits — Console Takussan » ; H1 et sous-titre « Le registre des demandes
  d'accès, de rectification, d'opposition, d'effacement et de portabilité, suivies jusqu'à leur
  échéance. ».
- **« Enregistrer une demande »** (dialogue « Enregistrer une demande reçue » : type, reçue par —
  courriel, courrier, téléphone, en personne —, nom et contact du demandeur, reçue le, **identifiant
  de compte** facultatif ; « L'échéance est calculée à partir de la date de réception. ») ;
  **« Exporter le registre »** (preuve de double facteur, fichier téléchargé).
- **Bandeau des retards** (« 1 demande a dépassé son échéance » + « Voir les demandes en retard »).
- *Filtres* : statut, type, **« En retard seulement »** ; compte ; « Réinitialiser ».
- *Table* « Registre des demandes de droits, par échéance » : **Échéance** (date, rouge et « En
  retard » si dépassée), Type, Demandeur (nom, contact), Reçue le (et le canal), Statut (Reçue, En
  cours, Répondue, Rejetée, Retirée), **Preuve de réponse** (fichier, taille), « Mettre à jour ».
- *Mise à jour* : statut, résumé de la réponse, **preuve** (PDF ou image, 10 Mo), « Passer au statut
  « Répondue » date la réponse. ».
- Alimentation automatique : une demande d'export crée une entrée « Portabilité », une demande
  d'effacement une entrée « Effacement » ; l'annulation de l'effacement la passe « Retirée »
  (ADR-0044 § 4). Vide : « Aucune demande de droits · Les demandes faites depuis l'application
  s'inscrivent ici d'elles-mêmes ; celles reçues autrement s'enregistrent à la main. »

**Ce que voit chaque niveau** : `super_admin` seul. Par URL, le `viewer` voit « Enregistrer une
demande », « Exporter le registre », les filtres, puis « Accès réservé aux super-administrateurs. »
(`privacy-requests-viewer-bureau.png`).

**Ce qui marche**

- C'est un **vrai registre** : canal, échéance calculée, preuve de réponse jointe, export.
- Le bandeau des retards et le filtre « En retard seulement ».
- L'état vide explique d'où viennent les demandes.

**Constats**

| Sév. | Où | Constat |
|---|---|---|
| P2 | échéance | **L'échéance n'avertit qu'une fois dépassée.** La table montre une date ; « En retard » n'apparaît qu'après. Rien ne dit « J-4 », rien ne signale une demande à 7 jours de l'échéance, ni sur la page ni sur l'accueil (constat P2 de la famille 08 sur les files manquantes). Pour une obligation légale, le retard est déjà la faute. |
| P2 | liens | **Une demande ne mène pas à la personne ni à ce qui y répond.** Le registre porte `user_id`, et des liens vers l'export et la demande d'effacement (ADR-0044 § 4), mais la table n'ouvre ni la fiche, ni l'export à transmettre, ni l'effacement planifié. Pour répondre à une demande d'accès, il faut aller chercher la personne dans Utilisateurs, lancer « Export RGPD » depuis sa fiche, revenir joindre la preuve. |
| P2 | saisie | **Rattacher un compte demande de taper son identifiant numérique** (champ « identifiant de compte », `CreatePrivacyRequestForm.tsx:171`) : l'opérateur doit d'abord trouver « 2 » dans une autre page. |
| P3 | page | « Mettre à jour » pour toute action ; le résumé de la réponse et le traitant (`handled_by`) ne se voient pas dans la table ; « Exporter le registre » ne dit pas le format. |

**Proposition — bureau** : une **file à échéance** : colonne « Échéance » en **jours restants**
(« dans 4 j », ocre sous 7 jours, rouge dépassé), triée par défaut ; bandeau « 1 demande à échéance
dans 4 jours » ; chaque demande s'ouvre en **panneau latéral** : demandeur (→ fiche du compte,
recherche de compte par nom dans la saisie), **ce qu'il faut faire selon le type** (Accès →
« Préparer l'export de ses données » ; Effacement → « Voir l'effacement planifié le … » ;
Rectification → « Ouvrir sa fiche »), réponse et preuve, journal de la demande.

**Proposition — téléphone** *(lisible)* : la file à échéance en liste, sans saisie.

**Approches de maquette** *(bureau 1440)*

| Approche | Ce qu'elle montre | Pour | Contre |
|---|---|---|---|
| **A — File à échéance + panneau de traitement** *(recommandée)* | Jours restants, tri par échéance, panneau par type avec le geste qui répond | On voit venir l'échéance ; on répond depuis la demande | Demande à l'API les liens (compte, export, effacement) dans la réponse |
| **B — Registre actuel enrichi** | Table actuelle + colonne « Jours restants » + lien vers la fiche | Minimal | Le traitement reste éclaté entre trois pages |
| **C — Demande en pleine page** | Une page par demande : frise (reçue, en cours, répondue), pièces, échanges | Trace complète, imprimable pour la CDP | Lourde pour un registre de quelques demandes par mois |

**Recommandation : A.**

---

## Navigation de la famille

**Aujourd'hui, au bureau** : six entrées réparties dans le groupe « Opérations » de la colonne
(Agences, Demandes d'upgrade ①, Utilisateurs, Super-admins, KYC) et « Plateforme » (Demandes de
droits), mêlées aux biens, à la modération et au Radar. Les pages se lient peu entre elles :

| De | Vers | Lien aujourd'hui |
|---|---|---|
| Passage en agence | fiche d'agence (KYC) | « Ouvrir l'agence et son dossier KYC » ✓ |
| Fiche d'agence | file KYC | ✗ (le KYC est instruit **dans** la fiche, autrement) |
| Fiche d'agence | passage en cours | ✗ |
| Fiche d'agence · Équipe | fiche d'un membre | ✗ (rôles en codes, pas de lien) |
| Fiche d'agence | utilisateurs de l'agence | « Voir tout » ✓ |
| Fiche d'utilisateur | agence | ✓ pour agent et bailleur, **✗ pour un admin d'agence** |
| Fiche d'utilisateur | demandes de droits, exports | ✗ |
| Demande de droits | fiche du compte | ✗ |
| Liste des utilisateurs | impersonation | ✓ (mais pas la fiche) |

**Proposé — la colonne « Comptes » de la coque c** (fixée par la famille 08) :

```
COMPTES
  Agences
  Passages en agence        ①
  KYC                       ①      (pastille = dossiers soumis ; point ocre si l'un attend > 48 h)
  Utilisateurs
  Opérateurs
  Demandes de droits        ①      (pastille = échéance sous 7 jours ou dépassée)
```

`viewer` : Agences seule ; `support` : Agences, Utilisateurs ; `super_admin` : les six (famille 08,
« Ce que voit chaque niveau, proposé »). Au téléphone, **KYC** est l'onglet du `super_admin`
(décision 9 de la famille 08) ; Agences est celui du `viewer`.

**Parcours relevés et leur coût**

| Tâche | Aujourd'hui | Proposé |
|---|---|---|
| Super-admin : décider un passage en agence dont le KYC manque | Liste → demande → défiler → découvrir le blocage → fiche d'agence → onglet KYC « À compléter » non instruisible → rien à faire : 5 gestes, sans issue | Liste « À décider » : colonne KYC « À compléter » → « Relancer pour le KYC » : 1 geste |
| Super-admin, téléphone : valider un KYC soumis | Menu → KYC → défiler la table à l'horizontale → « Instruire » → défiler jusqu'au panneau → ouvrir 3 pièces en onglets → revenir → « Vérifier » : ≥ 8 gestes, 3 sorties de la console | Onglet KYC → dossier → vignettes → « Vérifier » → confirmer : 4 gestes, sans sortir |
| Super-admin : vérifier une agence depuis la liste | « Vérifier » → taper VERIFIER → **refus 422** (KYC non vérifié) | Plus de « Vérifier » : « Examiner le KYC » quand il attend |
| Support : « l'admin de Dakar Immo ne peut plus se connecter » | Utilisateurs → recherche → fiche : « Aucun profil agence », pas de téléphone, verrou en pastille → retour à la liste pour le téléphone | Recherche → fiche : état, téléphone vérifié, verrou, « Débloquer », rattachement à Dakar Immo : 2 gestes |
| `viewer` : lire l'abonnement d'une agence | Agences → fiche → onglet KYC en erreur → Abonnement : squelette sans fin | Agences → fiche → Aperçu (plan dans l'en-tête) : 2 gestes |
| Super-admin : répondre à une demande d'accès | Registre → noter l'identifiant → Utilisateurs → fiche → « Export RGPD » → revenir au registre → joindre la preuve : 7 gestes, 3 pages | Registre → demande → « Préparer l'export » → joindre : 3 gestes |

---

## Transversal

- **Le geste avant le lien, dans cette famille.** Quatre pages (passages, KYC, opérateurs, demandes
  de droits) ne lisent aucun niveau : ouvertes par URL, elles rendent leurs boutons d'action
  (« Inviter un super-admin », « Enregistrer une demande », « Exporter le registre ») puis le refus de
  l'API. La fiche d'agence monte des onglets refusés, et deux boutons (« Nouvelle agence »,
  « Impersonifier » sur un opérateur) mènent à un refus **après** saisie. La règle de la famille 08
  vaut ici : un composant ne rend un bouton, un onglet ou un lien que si le niveau peut le suivre, et
  si l'**objet** le permet (KYC vérifié, personne non opératrice).
- **Les refus se déguisent.** En panne (« Impossible de charger les demandes pour le moment. »,
  « Impossible de charger le dossier KYC. »), en absence (« Aucun membre rattaché. »), en zéro (tuiles
  KYC à 0), en attente (squelette de l'abonnement). Un refus doit se lire « Réservé aux
  super-administrateurs · votre niveau : Lecture », jamais avec « Réessayer ».
- **Deux décisions qui n'en font qu'une.** Vérifier une agence et vérifier son KYC ; décider un KYC
  dans la file et dans la fiche. La refonte fait de la décision KYC la **seule** porte de la
  vérification, et lui donne **une** forme.
- **Gestes graves sans protection égale.** Suspendre demande phrase et motif ; **clore un
  abonnement** et **vérifier un KYC** partent au premier clic ; **affecter un plan** aussi.
- **Identifiants à l'écran** : « User #50 », « agence 1 », « #4 », « Demande #1 », « Dossier #1 »,
  `/slug`, valeurs d'énumération (« individual → standard ») et codes de rôle (« agency_admin
  customer »).
- **Vocabulaire** : « cross-tenant » (trois fois ; le glossaire écarte *tenant*), « upgrade »,
  « Impersonifier », « Dévérifier », « reset password », « 2FA », « Export RGPD », « Email ».
  Propositions : « toutes agences », « Passages en agence », « Consulter en tant que … », « Retirer
  la vérification », « Renvoyer l'accès », « double authentification », « Exporter ses données »,
  « E-mail ».
- **`<title>`** : générique sur 6 des 9 écrans (« Takussan — Immobilier au Sénégal ») ; « Détail
  agence », « Détail utilisateur » au lieu du nom.

---

## Synthèse

**Chantiers classés**

| # | Chantier | Pages | Sév. max | Effort | Pourquoi d'abord |
|---|---|---|---|---|---|
| A | **Une seule porte de vérification** : « Vérifier » / « Dévérifier » quittent liste et fiche ; la décision KYC vérifie ; une seule forme de décision KYC ; état KYC visible dans les listes d'agences et de passages | agences, fiche, passages, KYC | P1 | M | Ferme 2 P1 et le parcours sans issue des passages |
| B | **KYC au téléphone** : liste de dossiers, écran de dossier, pièces intégrées, barre de décision, « attend depuis », file « expirent sous 30 j » | KYC | P1 | M | Le geste urgent de la famille |
| C | **Le geste avant le lien, ici** : onglets de fiche filtrés, « Nouvelle agence », impersonation filtrée par objet, pages réservées propres, refus jamais lus comme vides | toutes | P1 | M | Le `viewer` et le `support` lisent des contre-vérités |
| D | **Fiche d'utilisateur de dépannage** : profil d'admin, contact et vérifications, gestes réversibles séparés des graves, impersonation sur la fiche, activité séparée | fiche d'utilisateur, liste | P1 | M | L'outil du support |
| E | **Fiche d'agence** : Aperçu par défaut, bande « À décider », contact, abonnement protégé (récapitulatif, phrase pour clore), historique, équipe en table | fiche d'agence | P1 | L | Le centre de la famille |
| F | **Passages en agence en file** : demandeur, KYC en colonne, décision collante avec la conséquence (plan, prix) | passages | P1 | M | Clients qui attendent 21 jours |
| G | **Demandes de droits à échéance** : jours restants, liens vers compte, export et effacement | demandes de droits | P2 | S | Obligation légale |
| H | **Opérateurs** : vocabulaire, changer de niveau, pas de retrait de soi, 2FA à exiger | opérateurs | P2 | S | Rare mais critique |

**Comptes** : 8 pages (9 écrans) auditées. **P0 = 0 · P1 = 8 · P2 = 31 · P3 = 9.**
Détail : agences 2 P1 · 3 P2 · 2 P3 ; fiche d'agence 3 P1 · 5 P2 · 1 P3 ; passages 1 P1 · 4 P2 ·
1 P3 ; KYC 1 P1 · 4 P2 · 1 P3 ; utilisateurs 0 P1 · 3 P2 · 1 P3 ; fiche d'utilisateur 1 P1 · 5 P2 ·
1 P3 ; opérateurs 0 P1 · 4 P2 · 1 P3 ; demandes de droits 0 P1 · 3 P2 · 1 P3. *(Recompté sur les
tables ci-dessus.)*

**Correctifs qui n'attendent pas de maquette** (sans choix de design) :

- `AgencyTeamTab` : lire l'erreur de la requête et ne plus dire « Aucun membre rattaché. » sur un
  refus (C) ;
- ne monter un onglet de fiche d'agence que si le niveau peut le lire ; onglet par défaut lisible par
  le niveau (C) ;
- confirmation (phrase + motif) sur « Clore l'abonnement » ; récapitulatif sur « Affecter » (E) ;
- ne pas monter `AdminAgencySubscriptionPanel` en écriture pour le `viewer` (C) ;
- masquer « Vérifier » quand le KYC de l'agence n'est pas vérifié (A, en attendant sa disparition) ;
- masquer « Nouvelle agence » hors `super_admin` (C) ;
- masquer « Impersonifier » sur soi, un opérateur et un compte non actif (C) ;
- `UserProfilesSection` : lister le profil d'admin d'agence (API et front) ; nom de l'agence au lieu
  de « agence 1 » (D) ;
- charger `submitter` et `agency` dans l'index des passages : plus de « User #50 » (F) ;
- traduire les rôles de l'onglet Équipe (E) ;
- masquer « Retirer » sur sa propre ligne d'opérateur (H) ;
- « RCCM » au lieu de « RC » (ADR-0104 § 4) ; `<title>` des six pages ; « cross-tenant » retiré.

## Décisions qui reviennent au porteur

1. **La vérification d'une agence.**
   a) **Une seule porte : la décision KYC.** « Vérifier » et « Dévérifier » disparaissent des
   cartes et de la fiche ; une agence est vérifiée quand son KYC l'est (c'est déjà l'effet de
   `KycWorkflowService`), et perd sa vérification quand il expire. Le retrait manuel de la
   vérification devient « Rejeter le KYC » ou « Suspendre ».
   b) Garder « Vérifier l'agence » comme geste distinct, mais ne l'offrir que KYC vérifié.
   c) Garder les deux gestes tels quels, en expliquant le refus.
   **Recommandation : a.** Deux gestes pour une décision, dont l'un n'a de sens que si l'autre est
   fait, c'est une source d'erreur ; b laisse un bouton qui ne sert jamais (le KYC vérifie déjà).

2. **L'onglet d'arrivée de la fiche d'agence.**
   a) Un onglet **« Aperçu »** pour tous (santé, plan, contact, événements récents), et une bande
   « À décider » quand le KYC ou un passage attend.
   b) KYC par défaut pour le `super_admin`, Abonnement pour le `viewer`, Équipe pour le `support`.
   c) Garder KYC par défaut, en filtrant les onglets.
   **Recommandation : a.** Une seule page qui s'adapte au niveau par ses onglets, pas par son point
   d'entrée ; la bande dit au super-admin ce qui attend sans lui imposer l'onglet.

3. **Les files de décision de la famille (KYC, passages en agence).**
   a) **Une forme commune** : file à gauche, panneau de décision à droite, pièces intégrées ; au
   téléphone, liste → écran → barre de décision.
   b) Le KYC dans la file (A du § 4), les passages en page (A du § 3).
   c) Chaque dossier en pleine page.
   **Recommandation : b.** Les passages portent des PDF de statuts qu'un panneau de 360 px lit mal ;
   la file KYC, elle, fonctionne déjà côte à côte. Si le porteur préfère une seule forme, a, au prix
   d'une visionneuse plus étroite.

4. **Où ouvrir l'impersonation.**
   a) **Sur la fiche seulement**, dans le menu des gestes sensibles, offerte si la personne est
   active et n'est pas un opérateur ; retirée de la liste.
   b) Sur la liste et la fiche, filtrée par objet.
   c) Sur la liste seulement (aujourd'hui), filtrée.
   **Recommandation : a.** On consulte « en tant que » après avoir lu la fiche et compris le
   problème ; « Quitter » ramène déjà à la fiche.

5. **Changer le niveau d'un opérateur.**
   a) Un geste API « changer de niveau » (motif, double facteur, journal), proposé dans la table des
   opérateurs ; ADR-0047 amendé.
   b) Un enchaînement dans le front : « Changer le niveau » retire puis réinvite, en le disant.
   c) Garder « retirer puis recoopter » à la main, et l'écrire sur la page.
   **Recommandation : a.** Un retrait suivi d'une invitation fait perdre l'accès entre les deux et
   oblige la personne à refaire sa double authentification ; c'est le geste le plus fréquent de la
   page après l'invitation.

6. **Les demandes de droits proches de l'échéance.**
   a) Une file « Demandes de droits » dans « À traiter » de l'accueil (famille 08) **dès 7 jours
   avant l'échéance**, une alerte (famille 08, § 3) à 3 jours, et la pastille de la colonne.
   b) La pastille de la colonne seule.
   c) Rien de plus que le bandeau des retards.
   **Recommandation : a.** Le retard sur une demande de droits est déjà une faute légale ; il doit se
   voir avant, là où le super-admin regarde chaque matin.

7. **Les gestes de dépannage du support sur la fiche d'utilisateur.**
   a) Deux groupes : **« Dépannage »** visible (débloquer, réinitialiser la double authentification,
   fermer les sessions, renvoyer l'accès) et un menu **« ⋯ »** pour les gestes graves (bloquer,
   effacer, exporter, consulter en tant que).
   b) Tous les gestes visibles, mais hiérarchisés (contour pour réversible, rouge pour définitif).
   c) Garder les boutons actuels, renommés.
   **Recommandation : a.** Le support fait les premiers dix fois par jour, les seconds rarement : les
   séparer évite l'effacement par erreur et allège l'en-tête.

## Retenu (délégué, 2026-12-03)

Le porteur a délégué le choix (« valide tes propres recommandations après mûre réflexion, sois
ambitieux », 2026-12-03). Retenu : **1a · 2a · 3b · 4a · 5a · 6a · 7a**, maquettes des approches
recommandées.

- **1a** : la vérification d'une agence n'a qu'une porte, la décision KYC. « Vérifier » et
  « Dévérifier » disparaissent ; le retrait passe par « Rejeter le KYC » ou « Suspendre ».
- **3b** : la file KYC garde le côte à côte (pièces dans le panneau) ; les passages en agence
  s'ouvrent en page, pour lire les statuts en PDF à largeur utile. Les deux partagent la barre de
  décision collante qui dit la conséquence.
- **5a** : « Changer de niveau » devient un geste d'API (motif, second facteur, journal), sans retrait
  ni nouvelle invitation ; **ADR-0047 est amendé par le ticket qui le porte, avant le code**
  (acceptation déléguée, même date).
- **6a** : la file « Demandes de droits » entre dans « À traiter » de l'accueil à 7 jours de
  l'échéance, une alerte à 3 jours (journal des alertes de TCK-3034).
