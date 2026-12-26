# ADR-0049 — Attribution des transactions et grand livre des commissions

- **Statut** : Accepté, **amendé deux fois le 2026-10-25** (cf. § *Amendement du 2026-10-25 —
  `commission_rate` est un terme de commission* et § *Amendement du 2026-10-25, bis — qui écrit la
  ventilation*)
- **Amendé aussi le 2026-12-25** : l'écran saisit la commission (§ 2) (cf. l'amendement daté de ce jour)
- **Amendé aussi le 2026-12-25** : les gestes d'une commission et les rapports reviennent au personnel (cf. l'amendement daté de ce jour)
- **Amendé le 2026-12-26** : la commission d'un bail activé par le bailleur se complète une fois (cf. le dernier amendement)
- **Date** : 2026-10-08
- **Tickets** : [TCK-595](../backlog/tickets/done/TCK-595-tableaux-de-bord-justes-et-pilotage.md)
- **Précise** : le principe non négociable n° 3 (montant décimal en base),
  [ADR-0031](0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md) (le prédicat « personnel de
  l'agence ») et [ADR-0039](0039-les-sorties-d-argent.md) (`commission_rate` du bail reste le taux de
  gestion lu par les reversements).

## Contexte

Relu dans le code sur `4da78b10` (`dev`, après TCK-586 à 594) :

- **Une commission n'a ni montant ni auteur.** Aucun code applicatif n'écrit `leases.commission_amount` :
  `StoreLeaseRequest` ne valide que `commission_rate`, et ni `UpdateLeaseRequest`, ni la factory, ni
  aucun seeder ne remplissent la colonne. Les tuiles « Commissions » de l'agent, de l'agence et de
  `GET /api/agencies/{a}/stats` valent donc 0 sur toute donnée réelle, et leurs tests sont verts
  seulement parce qu'ils posent la colonne à la main.
- **Aucun bail ne dit qui l'a négocié.** `leases` n'a pas de colonne de négociateur. La tuile de
  l'agent somme les commissions de toute son agence, sous le commentaire « proxy metric ».
- **La ventilation est saisie, puis jamais lue.** `property_collaborators.commission_share` est
  plafonné à 100 % sous le verrou du bien, mais aucun calcul ne le lit. `AgentProfile.commission_rate`
  n'a aucun lecteur métier.
- **`accepted_at` n'est jamais écrit** par l'application : `PropertyCollaboratorController::store` ne
  pose qu'`invited_at`, et il n'existe aucun parcours d'acceptation. Une règle réservée aux
  collaborateurs « acceptés » verserait 0 à tout collaborateur créé par l'API.
- **Les chiffres consolidés d'une agence n'ont pas de capacité.** `GET /api/dashboard/agency` s'ouvre à
  tout agent (`isAgentAt`). `reports.view_global` ne peut pas garder une vue d'agence : elle est
  réservée à la plateforme (`Capability::platformReserved()`), et aucun rôle d'agence ne peut la porter.

## Décision

**Un bail désigne son négociateur. Sa commission se fixe à la création, et l'activation la ventile une
seule fois dans un grand livre interne à l'agence, entre les collaborateurs `agent` éligibles et le
négociateur. Les chiffres consolidés d'une agence s'ouvrent par une capacité d'agence neuve,
`reports.view_agency`.**

### 1. Le négociateur : `leases.agent_id`

`leases.agent_id` → `users`, nullable, avec la FK `leases_agent_id_fk` (`nullOnDelete`) et l'index
`leases_agent_id_signed_at_idx (agent_id, signed_at)`.

- **Valeur saisie** (`agent_id` dans `POST /api/leases` et `PATCH /api/leases/{id}`) : le compte doit
  être du **personnel actif de l'agence du bien** au sens de `PersonnelDeLAgence::estPersonnel()`
  (TCK-590), c'est-à-dire joignable et `isStaffAt()` (ADR-0031 §1). Sinon **422**. Un bailleur, un
  client ou le compte d'une autre agence est refusé. Un bien sans agence n'a aucun négociateur possible.
- **Valeur par défaut** (`LeaseService::create`) : le créateur du bail s'il est personnel de l'agence du
  bien, sinon `null`. Un bailleur qui crée son propre bail ne se désigne pas.
- **Renouvellement** : `LeaseRenewalService` recopie `agent_id` sur le bail enfant.

**Qui écrit le négociateur et le montant (verif-595 B1).** `agent_id` et `commission_amount` sont les
**termes de commission** du bail (`LeaseService::COMMISSION_TERMS`), et les deux mêmes règles les
gardent, à la création (`POST /api/leases`) comme à la modification (`PATCH /api/leases/{id}`) :

> *Amendement du 2026-10-25* : `commission_rate` est le troisième terme de commission (P227.01,
> TCK-2286). Voir le § en fin de document.

- **Seul le personnel de l'agence du bail qui détient `leases.create`** les écrit
  (`LeaseService::maySetCommissionTerms()` : `staffAgencyId()` = l'agence du bail, et
  `canActAt(Capability::LeasesCreate, $agence)`). Sinon **403 `lease.commission_forbidden`**. Le
  bailleur, débiteur de la commission, ne les écrit jamais, et le locataire non plus. Un membre du
  personnel sans la capacité, non plus. Un `null` envoyé par `PATCH` est une écriture : il effacerait le
  négociateur. *Pourquoi `leases.create`* : c'est la capacité qui ouvre un bail au nom de l'agence, donc
  celle qui en fixe les conditions commerciales. Une capacité dédiée n'aurait aucun détenteur qui n'ait
  pas déjà celle-ci.
- **Ils sont refusés hors `draft`** : **422 `lease.commission_locked`**. Un bail activé a déjà ventilé
  sa commission (§3), et la réécrire ferait diverger le bail du grand livre. *Conséquence voulue* : un
  bail `pending_signature` ne change plus de négociateur. La question d'un contrat à « défiger » pour le
  changer ne se pose donc plus : `agent_id` n'est pas imprimé (`Lease::CONTRACT_UNPRINTED_COLUMNS`),
  mais il est figé dès que le bail quitte le brouillon.

Mesuré avant cette règle (verif-595, P1) : le bailleur ramenait la base de 300 000 à 1 avant
l'activation, choisissait le négociateur, puis réécrivait la commission après coup. La tuile d'agence
affichait alors 99 000 000 pour un grand livre de 0,30.

*Écarté* : un pivot `lease_agents` à plusieurs négociateurs. La co-négociation existe déjà sous forme de
collaborateurs du bien, avec leur part. Un second mécanisme pour la même chose se lirait comme deux
conventions concurrentes.

### 2. Le montant : `leases.commission_amount`

- **Saisi explicitement** (`numeric|min:0`) à la création et à la modification.
- **Dérivé pour une vente sans montant** : un bail `type=sale` qui porte `sale_price` et
  `commission_rate` mais pas de `commission_amount` naît avec
  `round(sale_price × commission_rate / 100, 2)`, **si son créateur pourrait l'écrire** (§1). Une vente
  ouverte par le bailleur ne dérive aucune commission : son taux ne vaut pas saisie de la commission de
  l'agence.
- **Aucune dérivation pour une location.** Son `commission_rate` reste le taux de gestion que lisent
  les reversements (ADR-0039). Le recopier en commission d'agence confondrait deux flux.
- Une modification après l'activation est **refusée** (§1, 422 `lease.commission_locked`), et ne
  régénérerait rien : le grand livre est figé à l'activation (§3). Corriger une ligne revient à
  l'annuler, geste de l'admin.

### 3. Le grand livre : `commission_entries`

Une table, `commission_entries` : `agency_id`, `lease_id`, `beneficiary_id` (→ `users`), `origin`
(`negotiator` | `collaborator`, chaîne de caractères, ADR-0007), `base_amount`, `share_percent`,
`amount` (`decimal(14,2)`), `currency`, `status` (`due` | `paid` | `cancelled`), `earned_at`, `paid_at`,
`paid_by_id`, `cancelled_at`, `cancelled_by_id`, `metadata`. Elle porte l'unicité
`commission_entries_lease_benef_uq (lease_id, beneficiary_id)` et l'index
`commission_entries_agency_benef_idx (agency_id, beneficiary_id, earned_at)`.

**Naissance** : `App\Listeners\Lease\GenerateCommissionEntries` écoute `LeaseActivated` (déjà
`ShouldDispatchAfterCommit`) et appelle `CommissionLedgerService::generateFor(Lease)`.

- La base est `leases.commission_amount`. Sans base positive ou sans agence, aucune ligne n'est créée.
- `earned_at` = `signed_at` du bail, l'instant de l'activation.
- **Idempotence** : l'insertion passe par `insertOrIgnore` sur l'unicité `(lease_id, beneficiary_id)`.
  Une seconde émission de `LeaseActivated` n'ajoute rien. On n'insère pas « au cas où » en attrapant
  l'exception, ce qui violerait le piège PostgreSQL n° 1.

**Ventilation** (le premier point est tranché par la session le 2026-10-06, les autres sont les options
retenues par défaut) :

1. **Collaborateurs.** Chaque collaborateur `role=agent` du bien dont le `user_id` est, **au moment de
   l'activation**, personnel de l'agence du bien (`isStaffAt()`, le prédicat qu'applique
   `CollaboratorEligibleForProperty`, TCK-586 §5), reçoit `commission_share` % de la base.
   **`accepted_at` n'est pas lu** : rien ne l'écrit, et ce ticket n'ajoute aucun parcours
   d'acceptation. Un collaborateur dont le profil a été supprimé ou suspendu depuis son ajout ne reçoit
   rien.
2. **Négociateur.** Il reçoit le `commission_rate` % de son `AgentProfile` actif dans l'agence du bail,
   plafonné à `100 − Σ parts des collaborateurs servis`. Un négociateur sans profil agent (un admin
   d'agence) a un taux nul.
3. **Négociateur également collaborateur** : une seule ligne, d'origine `negotiator`, dont la part vaut
   sa part de collaborateur augmentée de son taux plafonné. Le détail des deux parts est conservé dans
   `metadata`.
4. **Le reliquat reste à l'agence, sans ligne.** Une part nulle ne crée pas de ligne.

Par construction, Σ des lignes ≤ `commission_amount`.

**Résiliation** : les lignes restent `due`, et l'admin peut les annuler. **Renouvellement** : aucune
ligne. Depuis TCK-596, un renouvellement né `pending_signature` émet `LeaseActivated` à sa signature :
`CommissionLedgerService::generateFor` refuse donc tout bail qui porte `renewed_from_lease_id`. Seul
`agent_id` est recopié.
**Aucun rattrapage** des baux existants : ils n'ont ni montant ni négociateur, et inventer l'un ou
l'autre serait faux.

**Lecture et gestes** (`GET /api/commissions`, `POST /api/commissions/{id}/mark-paid|cancel`) :

- Le grand livre est **interne à l'agence**.
- Un membre du personnel ne lit que ses lignes, sauf s'il détient `reports.view_agency` à l'agence : il
  lit alors toutes celles de l'agence. Ce périmètre a **une seule définition**,
  `CommissionEntry::scopeVisibleTo()`, que lisent l'index **et** l'export `commissions`
  (verif-595 M2 : l'export ne bornait qu'à l'agence).
- `mark-paid` et `cancel` exigent `payouts.approve` à l'agence de la ligne (`CommissionEntryPolicy`), et
  seule une ligne `due` change d'état. Chaque geste est journalisé (`activity('CommissionEntry')`).
  Le bénéficiaire ne solde pas sa propre ligne. Les deux gestes rejoignent la famille protégée de
  `ProtectedActions` (2FA de l'admin d'agence), et `mark-paid` le step-up, comme
  `payouts/{payout}/mark-processed` (TCK-594).
- Le versement effectif (mobile money) est hors périmètre : seul le marquage est livré.

*Écarté* : calculer la commission à la volée depuis le bail et les parts courantes. Une part modifiée
après coup, ou un agent parti de l'agence, réécrirait l'historique d'un mois déjà clos. *Un chiffre ne
se reconstruit pas depuis un état courant.*

### 4. Les chiffres consolidés d'une agence : `reports.view_agency`

Un cas neuf, `Capability::ReportsViewAgency = 'reports.view_agency'` (bloc `reports.*`), absent de
`platformReserved()`, donc dans `agencyAssignable()`. Le rôle système `agency_admin`
(`SystemRoleCapabilities::agencyAdmin()` = `agencyAssignable()`) la reçoit par construction, l'agent
jamais. Les agences existantes la reçoivent par `membership:reconcile-system-roles` (joué par
`docker/release.sh`, TCK-528). Un rôle personnalisé ne la reçoit pas d'office.

Elle garde `GET /api/dashboard/agency`, `GET /api/agencies/{a}/stats`, `team-performance`,
`finance/aging` et `GET /api/dashboard/agent?scope=agency`. Le super-admin passe par sa branche
plateforme. Une agence `individual` reçoit 403 sur les vues cross-équipe (`features.md` §1.12).

*Écarté* : rouvrir `reports.view_global` aux rôles d'agence. Elle désigne une lecture
**multi-agences** ; la confondre avec la vue d'une agence ferait d'un admin d'agence un lecteur
potentiel de la plateforme.

### 5. La tuile « Commissions » de l'agence

`finance.commission_month` = Σ des bases des baux **activés dans le mois** (`signed_at` dans le mois,
hors `draft` et `pending_signature`). Un bail résilié depuis reste compté, de même que ses lignes restent
`due`. L'ancienne règle, qui excluait `terminated`, faisait disparaître du mois de signature une
commission acquise.

**La base se lit au grand livre dès que le bail y a une ligne** (`base_amount`, copiée à l'activation,
quel que soit le statut de la ligne), et dans `leases.commission_amount` sinon
(`DashboardAgencyService::commissionBasesBetween()`, que lisent aussi le cumul annuel et la série
`scope=agency`). Une écriture de `leases.commission_amount` après l'activation, même directe en base,
ne déplace donc pas la tuile d'un bail ventilé (verif-595 B1).

*Écarté* : lire la tuile dans le grand livre **seul**. Le reliquat reste à l'agence sans ligne (§3), donc
un bail dont aucune part n'est servie (négociateur à 0 %, aucun collaborateur, ou un admin négociateur)
n'a aucune ligne. Il compterait 0 pour une commission que l'agence garde **entière**. Mesuré :
`DashboardAgentScopeTest` passe de 800 000 à 300 000. Pour ces baux, `leases.commission_amount` est la
seule trace, et §1 la fige hors `draft`.

La tuile de l'agent lit **ses** lignes du grand livre (`beneficiary_id` = lui, `status ≠ cancelled`,
`earned_at` dans la période).

## Conséquences

- La commission d'un bail créé avant cette décision vaut 0 et ne produit aucune ligne. C'est vrai, et
  c'est affiché comme tel.
- Le grand livre devient la seule source de la commission **d'un agent**. La commission **de l'agence**
  lit sa base figée au grand livre quand le bail en a une, sinon `leases.commission_amount` (§5). Les
  deux diffèrent du reliquat, ce qui est voulu.
- Le bailleur et le locataire ne lisent pas `commission_amount` : `LeaseResource` ne le rend qu'au
  personnel de l'agence du bail et au super-admin (verif-595 m6).
- L'admin peut annuler une ligne, mais ne peut pas la modifier. Une erreur de part se corrige en
  annulant la ligne, puis par un geste hors de ce ticket (aucune saisie manuelle n'est livrée).
- Une seconde activation est impossible (`lease.not_draft_activate`), et l'unicité tient même si un
  écouteur est rejoué.
- Un collaborateur ajouté **après** l'activation ne reçoit rien. Un collaborateur retiré avant
  l'activation ne reçoit rien non plus.

## Application

- Schéma : migrations `add_agent_id_to_leases_table` et `create_commission_entries_table`.
- Code : `App\Services\Commission\CommissionLedgerService`, `App\Listeners\Lease\GenerateCommissionEntries`,
  `App\Models\CommissionEntry`, `App\Policies\CommissionEntryPolicy`,
  `App\Http\Controllers\Api\CommissionEntryController`, `routes/api/commissions.php`.
- Tests : `tests/Feature/Commission/CommissionLedgerTest.php` (ventilation, éligibilité sans
  `accepted_at`, idempotence, résiliation, renouvellement, plafond, vente),
  `CommissionEntryApiTest.php` (cloisonnement, 403 de l'agent, 200 de l'approbateur, journal), et
  `tests/Feature/Dashboard/DashboardAgencyAccessTest.php` (capacité). Chaque refus est prouvé par
  ablation.

## Amendement du 2026-10-25 — `commission_rate` est un terme de commission

Décision du porteur du 2026-10-25 sur P227.01 (TCK-2286). Relevé sur `b4d905cd3`.

**Constat.** `LeaseService::COMMISSION_TERMS` ne comptait que `commission_amount` et `agent_id`.
`StoreLeaseRequest` et `RenewLeaseRequest` acceptaient `commission_rate` de 0 à 100, et le
renouvellement est ouvert au bailleur (`LeasePolicy::renew`). Or le `commission_rate` d'une location est
le taux de gestion que le reversement retient (§ 2, ADR-0039 ; `PayoutCalculator` prend celui du bail
avant celui de l'agence). Mesuré : le bailleur créait son bail au taux 0, puis renouvelait au taux 0
(201), et le reversement ne retenait rien.

**Décision.** `commission_rate` rejoint `LeaseService::COMMISSION_TERMS`. Le § 1 s'y applique tel quel :
seul le personnel de l'agence du bail qui détient `leases.create` l'écrit, sinon **403
`lease.commission_forbidden`**. La règle vaut à la création (`POST /api/leases`) et au renouvellement
(`POST /api/leases/{id}/renew`, `LeaseRenewalController`). Absent d'un renouvellement, le taux suit le
parent. `PATCH /api/leases/{id}` ne l'accepte pas : un taux posé ne change que par un renouvellement du
personnel.

**Conséquences.**

- Une vente ouverte par le bailleur ne porte plus de taux du tout (403). Elle naît donc sans commission,
  comme le § 2 le voulait déjà.
- Sur un bien sans agence, personne ne fixe le taux (`maySetCommissionTerms` rend `false`) : le
  bailleur direct qui en envoie un reçoit 403, pour un taux qu'aucun reversement d'agence ne lit.

**Ce qui n'est pas gardé.** Les baux existants gardent leur taux, y compris un taux 0 posé par un
bailleur. Rien ne le corrige en masse.

## Amendement du 2026-10-25, bis — qui écrit la ventilation

Décision du porteur du 2026-10-25 sur P241.01, P241.02 et P241.03 (TCK-2364). Relevé sur
`0553e6c38`.

**Constat.** Le § 1 dit qui écrit les termes du bail, mais rien ne disait qui écrit la ventilation
de la « Ventilation » § 1 et § 2 :

- **Les parts des collaborateurs** (`property_collaborators.commission_share`) s'écrivaient sous le
  seul `update` du bien, que le bailleur tient par `properties.update_own`. Mesuré : le bailleur
  donnait 100 % à l'agent de son choix (201), ramenait à 0 la part posée par l'admin (200), recopiait
  la ventilation en copiant son bien, et lisait les parts de tous. Le bail activé ne créditait alors
  que son agent, et le négociateur ne recevait rien.
- **Le taux du négociateur** (`agent_profiles.commission_rate`) n'avait aucun écrivain dans l'API. La
  règle 2 ne servait que les tests, qui le posent par factory. En base de développement, aucun des 20
  profils d'agent ne portait de taux.

**Décision.**

1. **Les parts suivent la règle des termes du bail** (§ 1) : seul le personnel de l'agence du bien
   qui détient `leases.create` (`LeaseService::maySetCommissionTerms`, désigné par
   `PropertyPolicy::manageCommissionShares`) les écrit, et seul lui les lit.
   - **Ajout** : une part non nulle par un autre appelant rend **403
     `property.commission_share_forbidden`**, et aucune ligne. L'ajout sans part, ou à 0, reste à qui
     tient `update` du bien, le bailleur compris.
   - **Modification** : changer la part, l'effacer comprise, rend le même 403. Renvoyer la part telle
     qu'elle est n'écrit rien.
   - **Copie du bien** : les lignes suivent la copie, avec leur part si celui qui copie pourrait
     l'écrire, sans part sinon.
   - **Lecture** : `GET /api/properties/{id}/collaborators`, les réponses de l'ajout et de la
     modification, et `collaborators` de `PropertyResource` omettent `commission_share` pour tout
     autre lecteur. La clé manque, plutôt que de valoir `null`, qui dirait « aucune part ».
2. **Le taux du négociateur s'écrit sur la fiche de membre**, sous `team.assign_role` dans l'agence du
   profil (`AgentProfilePolicy::setCommissionRate`) : `PATCH /api/profiles/{agent_profile}/commission-rate`,
   de 0 à 100, `null` l'efface. C'est la capacité qui garde déjà le rôle de la même fiche ; l'agent ne
   fixe pas son propre taux. L'action est protégée comme les autres gestes d'équipe
   (`ProtectedActions::AGENCY_TWO_FACTOR`). La fiche lit le taux dans `meta.role_assignments` de la
   liste des membres, sur la ligne d'un profil d'agent, sous la même capacité.
3. **La règle 2 de la ventilation reste** telle qu'elle est écrite.

**Conséquences.**

- Le bailleur garde ses gestes sur les collaborateurs de son bien (ajouter sans part, changer un
  rôle, retirer), mais plus sur la commission de l'agence.
- Le super-admin écrit et lit les parts par le `Gate::before` global, comme toute policy. Le § 1 ne
  lui ouvre pas les termes du bail, qui passent par l'appel direct à `maySetCommissionTerms`.
- Sur un bien sans agence, personne n'écrit de part (`maySetCommissionTerms` rend `false`). Un tel
  bien n'a déjà pas de collaborateur (`CollaboratorEligibleForProperty`).

**Ce qui n'est pas gardé.**

- Les parts déjà posées par un bailleur restent en base : rien ne les corrige en masse, et un bail
  déjà activé a figé son grand livre (§ 3).
- Le bailleur qui change le rôle d'une ligne `agent` hors d'`agent`, ou qui retire un collaborateur,
  efface encore sa part (TCK-1448). Il ne la donne à personne : la part libérée va au négociateur
  plafonné, ou reste à l'agence.
- Aucun profil d'agent existant ne reçoit de taux : sans saisie sur la fiche, le négociateur reste à
  0, comme avant.

## Amendement du 2026-12-25 — la commission se saisit à l'écran (§ 2)

*Décisions du porteur du 2026-12-25 (« Ok, je valide tout »), piste P304.04.*

Aucun écran n'écrivait le montant du § 2 : un bail créé dans l'application n'entrait donc jamais au grand livre. Le formulaire porte
un champ « Commission », pour le personnel seulement. Il est prérempli sur une vente par le prix multiplié par le taux de l'agence.
Il est vide et demandé sur une location, où 0 se saisit. Le taux de l'agence ne se recopie pas sur une location : il figerait celui
des reversements.

## Amendement du 2026-12-25 — les gestes d'une commission et les rapports reviennent au personnel

*Décisions du porteur du 2026-12-25 (« Je valide les pistes »), pistes P311.04, P311.05 et P314.08.*

1. **Solder et annuler une commission exigent d'être du personnel de l'agence** de la ligne, en plus de `payouts.approve` (§ 3).
   Les chiffres consolidés du § 4 aussi, en plus de `reports.view_agency`.
2. **« Remettre à payer » rend une ligne soldée ou annulée à l'état `due`**, sans changer son montant. Le geste revient à qui peut
   payer, jamais au bénéficiaire, sous la même 2FA, avec motif, journal et avis. Il remplace le « geste hors de ce ticket » du § 3.

## Amendement du 2026-12-26 — la commission d'un bail ouvert et activé par le bailleur

*Décision du porteur du 2026-12-26 (« ok pour tout »), piste P351.07.*

1. **Les administrateurs sont avertis dès que le bailleur crée un bail** sur un bien de l'agence, pendant que l'agent et la commission se saisissent encore.
2. **Après l'activation, l'administrateur complète une seule fois** l'agent et le montant de la commission, si le bailleur a activé le bail et que les deux
   sont vides. Les lignes du grand livre naissent à ce moment (§ 3). C'est la seule exception à `lease.commission_locked` (§ 1 et § 2).
