# API Query Builder — spatie/laravel-query-builder

Le backend utilise [spatie/laravel-query-builder](https://spatie.be/docs/laravel-query-builder) pour exposer des filtres, un tri, des inclusions et la sélection de champs depuis le frontend.

---

## Query params disponibles

### Filtres

```
GET /api/properties?filter[status]=available
GET /api/properties?filter[status]=available&filter[type]=apartment
GET /api/customers?filter[pipeline_stage]=lead
```

**Filtre textuel (recherche multi-champs) :**
```
GET /api/properties?filter[search]=villa mermoz
GET /api/customers?filter[search]=Amadou
GET /api/users?filter[search]=Fatou
```

**Filtres de range (min/max) :**
```
GET /api/properties?filter[price_min]=50000&filter[price_max]=200000
GET /api/properties?filter[area_min]=80
GET /api/leases?filter[monthly_rent_min]=100000
```

Sur une colonne de date, la borne se juge selon le cast (`RangeFilter`, TCK-2768) : un jour `AAAA-MM-JJ` strict,
jour réel, années 1970-2199 (`JourIso`) sur une colonne `date` ; un jour ou un instant ISO 8601, années 1970-2100
(`InstantIso`) sur un horodatage. Les bornes `filter[date_from|date_to]` qui passent par `DateBoundaryFilter`
admettent un jour ou un instant (`InstantIso`). Toute autre forme (« 12/11/2026 », « 99999-01-01 ») rend 422
([features.md §2.4](features.md#24-recherche--filtres)).

### Tri

```
GET /api/properties?sort=-price        # décroissant
GET /api/properties?sort=price         # croissant
GET /api/leases?sort=-monthly_rent
GET /api/customers?sort=last_name
```

### Inclusions (eager loading)

```
GET /api/properties?include=address,owner
GET /api/leases?include=property,tenant
GET /api/customers?include=addresses,tags
```

**Compter les relations :**
```
GET /api/properties?include=bookingsCount,leasesCount,reviewsCount
```

### Sparse fieldsets (sélection de champs)

Réduit les données retournées aux seules colonnes nécessaires. Le nom de la ressource correspond au nom de la table (pluriel snake_case).

```
GET /api/properties?fields[properties]=id,title,price,status
GET /api/customers?fields[customers]=id,first_name,last_name,email,status
GET /api/leases?fields[leases]=id,property_id,monthly_rent,status,start_date,end_date
```

**`fields` et `include` ne valent que pour les listes. Un `show` rend la ressource de détail
entière** (P60.03, TCK-1067). Le front n'envoie donc aucun `fields[...]` à une route de détail
(`GET /api/<ressource>/{id}`) ; `src/lib/queries/__tests__/show-sans-fields.garde.test.ts` le
garde. Relevé du 2026-10-19 : les `show` chargent des relations fixes et ignorent `fields` ;
`CustomerController::show` est le seul à passer par `buildQuery`, et trois `show` lisent encore
`include=` (`Customer`, `MaintenanceRequest`, `BankStatement`).

**Exception : le locataire du show du bail** (TCK-2780). `GET /api/leases/{id}` ne rend `tenant` que
sous `include=tenant`, et `fields[customers]` en borne le bloc à `id` et aux clés demandées. Sans
`fields`, le bloc est entier. Les gardes de `CustomerResource` se jugent sur la fiche complète : une
clé demandée n'ouvre aucun droit. Le reste du bail n'est jamais borné (pas de `fields[leases]`). La
garde du front n'admet que `fields: { customers: CHAMPS_DU_LOCATAIRE_… }` vers ce show.

```
GET /api/leases/42?include=property,tenant&fields[customers]=id,first_name,last_name
```

**La liste des baux suit la même règle** (TCK-2803) : `GET /api/leases` ne rend `tenant` que sous
`include=tenant`, et `fields[customers]` borne le bloc de chaque ligne exactement comme celui de la
fiche — la liste et la fiche acceptent la même forme. Ce n'est pas spatie qui borne : il cherche les
champs d'une relation incluse sous le nom de la relation au pluriel (`fields[tenants]`, qu'`allowedFields`
refuse, 400) et charge donc le locataire entier ; c'est `LeaseController::index` qui borne le rendu,
après les gardes. Une requête qui demande `include=tenant` porte `fields[customers]` (garde du front :
`liste-des-baux-locataire.tck-2803.test.ts`).

```
GET /api/leases?include=tenant,property&fields[customers]=id,first_name,last_name
```

Les réponses des gestes sur un bail (création, modification, activation, résiliation, préavis,
signature, renouvellement, révision, restitution de caution) ne rendent **jamais** `tenant` : l'écran
relit la fiche ou la liste.

Pour une lecture légère d'une seule ligne (un titre d'onglet, un en-tête), passer par la liste
filtrée par id, avec ses `fields` :

```
GET /api/leases?filter[id]=42&fields[leases]=id,reference_number&per_page=1
```

### Pagination

```
GET /api/properties?per_page=50
GET /api/properties?per_page=10&page=2
```

---

## Filtres disponibles par ressource

### Property
| Param | Type | Description |
|---|---|---|
| `filter[id]` | exact | un ou plusieurs ids, séparés par des virgules (TCK-2524) — voir ci-dessous |
| `filter[status]` | exact | `draft`, `available`, `rented`, `sold`, ... |
| `filter[type]` | exact | `apartment`, `house`, `villa`, ... |
| `filter[contract_type]` | exact | `sale`, `rental`, ... |
| `filter[user_id]` | exact | ID du propriétaire |
| `filter[agency_id]` | exact | ID de l'agence |
| `filter[bedrooms]` | exact | Nombre de chambres |
| `filter[bathrooms]` | exact | Nombre de salles de bain |
| `filter[featured]` | exact | `1` ou `0` |
| `filter[currency]` | exact | `XOF`, `EUR`, `USD`, ... |
| `filter[price_min]` | range | Prix minimum |
| `filter[price_max]` | range | Prix maximum |
| `filter[area_min]` | range | Surface minimum (m²) |
| `filter[area_max]` | range | Surface maximum (m²) |
| `filter[search]` | search | Recherche dans title, reference_number, description — **par la base, pas par Scout** (`Property::rechercheParLaBase()`, TCK-578) : tous statuts, sans tolérance aux fautes, la référence exacte en tête puis le titre |
| `filter[public]` | callback | `1` : les biens EN LIGNE (`Property::scopePublic`, ADR-0097) |
| `filter[occupancy]` | callback | TCK-2637 — `occupied` (bail courant, préavis compris), `notice` (bail courant en préavis), `vacant` ; autre valeur → 422 |
| `filter[listing]` | callback | TCK-2638 — l'état d'annonce, une partition : `online` (= `filter[public]=1`), `pending` (pas en ligne ; `pending` ou `pending_review`), `draft` (pas en ligne ; brouillon), `offline` (tout le reste, négation de `scopePublic`) ; autre valeur → 422 |
| `filter[rent_late]` | callback | TCK-2637 — `1` : le loyer du mois en retard sur le bail courant que l'appelant peut lire |
| `filter[tenant]` | callback | TCK-2637 — chaque mot dans le prénom ou le nom du locataire du bail EN COURS lisible par l'appelant (casse repliée, accents non) |
| `filter[owner_profile_id]` | callback | TCK-2905 — les biens d'un profil bailleur : `user_id` du profil dans l'agence du profil, OU `pending_owner_profile_id` (bailleur invité sans compte). Borné à l'agence du personnel de l'appelant (ou à ses propres profils, super-admin sans borne) : un profil d'une autre agence ou inconnu rend une liste vide ; non entier → 400 ; une liste vaut un filtre absent |
| `filter[agent]` | callback | TCK-2926 — les biens que ce membre gère (`Property::scopeManagedBy`, la règle de « Mes chiffres » : saisis par lui ou suivis en collaborateur `agent|manager`), dans l'agence du personnel de l'appelant ; un compte qui n'est pas membre de cette agence ou inconnu rend une liste vide (super-admin sans agence : toutes agences) ; non entier → 400 ; une liste vaut un filtre absent |
| `sort` | `-price`, `price`, `-created_at`, `area`, `bedrooms`, `featured`, `retard` | `retard` (TCK-2637) : loyers du mois en retard d'abord, le plus ancien en tête, puis les autres |

**`filter[id]`** (TCK-2524) — lire des biens par leurs ids, avec leurs `fields` : la vitrine de
l'agence nomme ainsi les biens de sa sélection, quel que soit leur rang dans la liste.

```
GET /api/properties?filter[id]=839,838&filter[agency_id]=1&fields[properties]=id,title,reference_number&per_page=6
```

- **Format** : une liste d'entiers séparés par des virgules, chacun de **18 chiffres au plus**. Une
  valeur non entière ou plus longue rend **400**, pas 500 (`ExactIdentifierFilter`, comme tout filtre
  `id` / `*_id`).
- **Le périmètre de l'appelant est inchangé** : le filtre restreint la liste que l'appelant voit déjà,
  il n'en ouvre aucune. Un id qu'il ne voit pas ne rend rien, sans erreur.
- **Où il vaut** : sur toute liste qui passe par `Property::buildQuery()`, c'est-à-dire
  `GET /api/properties` (`PropertyController::index`), `GET /api/properties/{property}/children`
  (`PropertyChildrenController::index`), `GET /api/me/owner-profiles/{owner_profile}/properties`
  (`Me\OwnerProfileController::properties`) et `GET /api/admin/agencies/{agency}/properties`
  (`Admin\AgencyDetailController::properties`). La liste se relit par
  `grep -rn "Property::buildQuery" takussan-api/app`.

**Occupation et présence en ligne** (TCK-2637, ADR-0097) — sur `GET /api/properties` et
`GET /api/properties/{property}` seulement :

```
GET /api/properties?include=occupancy,online&fields[properties]=id,title&sort=retard
GET /api/properties/portfolio-summary?filter[user_id]=42
```

- **`include=online`** → `is_online` (booléen), sur la liste comme sur la fiche ; absent sans
  l'inclusion. Ce n'est **pas** un champ de `fields[properties]` (`…,is_online` → 400) : un champ
  calculé derrière les sparse fieldsets est la voie écartée d'ADR-0021. Une requête pour la page,
  le même code que `filter[public]`.
- **`include=occupancy`** : `{state, vacant_since, lease, tenant, rent, current_month}` —
  `lease`, `tenant`, `rent` et `current_month` seulement si l'appelant peut lire le bail (la clause
  de `GET /api/leases`) ; `null` sur un bien vacant. `current_month.status` : `paid`, `late`,
  `partial`, `due` ou `none` (la règle du relevé du bailleur).
- **`portfolio-summary`** : `{total, occupied, vacant, for_sale, vacant_over_60_days, notice, rent_late,
  rent_late_amount, online, pending_validation, drafts, offline, sold_or_rented, archived}` sous la
  portée et les filtres de la liste ; chaque compte égale le `meta.total` de la liste filtrée
  correspondante. TCK-2638 : `online + pending_validation + drafts + offline = total` (`filter[listing]`) ;
  `sold_or_rented` ouvre `filter[status]=sold,rented`, `archived` ouvre
  `include_archived=1&filter[status]=archived` et se compte toujours avec les archivés.
- Les autres listes de biens (`children`, `me/owner-profiles/…/properties`, `admin/agencies/…`)
  acceptent les filtres et `include=occupancy,online`, mais ne rendent ni `occupancy` ni `is_online`.
- **`include=offlineReasons`** (TCK-2678, ADR-0097 § 5) → `offline_reasons`, la liste des conditions
  de « en ligne » que le bien ne remplit pas, dans l'ordre : `agency_inactive`, `status_<statut>`,
  `not_published`, `private`, `test` ; lues sur `Property::conditionsEnLigne()`, la définition même de
  `scopePublic`. Servi sur `GET /api/properties` et `GET /api/properties/{property}`, au seul personnel
  de l'agence du bien sous son profil actif, au bailleur du bien et au super-admin (`MotifsHorsLigne`) ;
  aucun autre lecteur ne reçoit la clé. Pas plus qu'`is_online`, ce n'est un champ de `fields[properties]`.
- **`include=stats30d`** (TCK-2905, ADR-0117 § 4) → `stats_30d { views, contacts, visits }`, sur
  `GET /api/properties` seulement : les 30 derniers jours, aujourd'hui compris. `views` : les vues datées
  (`property_daily_views`) ; `contacts` : les pistes du bien (formulaire, WhatsApp, appel) et les fils directs
  ouverts sur le bien par un autre que son titulaire ; `visits` : les visites demandées ou terminées dans la
  fenêtre, hors annulées. Trois requêtes pour la page, quel que soit le nombre de biens. Pas un champ de
  `fields[properties]` ; jamais sur la liste publique.
- **`include=maintenanceSummary`** (TCK-2906, fiche `GET /api/properties/{id}` seulement) →
  `maintenance_summary { total, open, latest_open { id, title, status } | null }` : les interventions du bien
  que le lecteur lit (portée de `GET /api/maintenance-requests`), « ouvertes » hors terminées, closes,
  annulées et refusées ; la dernière ouverte par date de création puis id. Une requête.
- **`owner_profile_id`** (fiche seulement, appelant connu ; TCK-2639) : le profil de bailleur du
  titulaire dans l'agence du bien, rendu à qui la fiche de ce bailleur s'ouvrirait
  (`OwnerProfilePolicy::isInActorAgency` et `viewDetail`), `null` pour tout autre.

### Customer
| Param | Type | Description |
|---|---|---|
| `filter[status]` | exact | `active`, `inactive`, ... |
| `filter[pipeline_stage]` | exact | `lead`, `prospect`, `client`, ... |
| `filter[agency_id]` | exact | ID de l'agence |
| `filter[search]` | search | Recherche dans first_name, last_name, email, phone |
| `sort` | `-created_at`, `first_name`, `last_name`, `status`, `next_action_at`, `follow_up_days`, `last_contacted_at` | `follow_up_days` et `last_contacted_at` retombent sur la date de création hors personnel de l'agence |
| `sort=pipeline_stage` | calculé | TCK-2889 — par le RANG de l'étape dans le pipeline (l'ordre de `CustomerPipelineStage` : nouveau, prospect, qualifié, négociation, gagné, perdu), jamais l'ordre alphabétique des codes ; une valeur inconnue en dernier (`CustomerPipelineStageSort`) |
| `sort=referent` | calculé | TCK-2889 — par le nom affiché du référent de la fiche (celui de l'attribut `referent` et de `filter[referent]`), en `COLLATE "und-x-icu"` ; sans référent en dernier dans les deux sens (`CustomerReferentSort`) |
| `filter[referent]` | `me` \| `none` \| `{user_id}` | TCK-2588 — le référent (relation `agent_client` principale et active) ; `me` dans l'agence active ; autre forme → 422 |
| `filter[follow_up]` | `1` \| `0` \| `week` | TCK-2588 — `1` : les fiches à relancer, `0` : les autres (`CustomerFollowUpQuery`). TCK-2890 — `week` : les fiches à relancer ET celles d'une étape vivante dont la prochaine action (l'instant de `sort=next_action_at`) tombe d'ici dimanche soir, heure de Dakar, sans être échue (« Relances prévues cette semaine »). Hors personnel de l'agence : `1` et `week` ne rendent rien, `0` ne retire rien |
| `fields[customers]=…,suggested_stage` | calculé | TCK-2591 — `{to, reason, at}` ou `null` : l'étape que propose le dernier fait postérieur au dernier changement d'étape (ADR-0103 § 5) ; jamais une colonne |

`GET /api/customers/pipeline-stats` (TCK-2591) accepte `scope=mine` (= `filter[referent]=me`, qu'aucun autre `filter[referent]` ne peut contredire : 422) ou `scope=agency` (CRM de l'agence active, 403 sans `crm.view_all`), et les MÊMES `filter[…]` que la liste des clients ; sans `scope`, la lecture de la fiche, comme avant. Rend aussi `median_days_in_stage` et `exits_last_30d` ; `conversion_rate` se lit dans le journal des étapes.

### Lease
| Param | Type | Description |
|---|---|---|
| `filter[id]` | exact | lecture légère d'un bail (TCK-1067) |
| `filter[status]` | exact | `active`, `expired`, `terminated`, ... |
| `filter[type]` | exact | `rental`, `sale` |
| `filter[property_id]` | exact | |
| `filter[tenant_id]` | exact | |
| `filter[currency]` | exact | |
| `filter[monthly_rent_min]` | range | |
| `filter[monthly_rent_max]` | range | |
| `filter[a_traiter]` | booléen | TCK-2642 — au moins un motif de la file « À traiter » ; `1`/`0`, autre valeur → 422 |
| `filter[motif]` | énuméré | TCK-2642 — `signature_pending`, `notice_received`, `rent_late`, `late_fee_unpaid`, `rent_review_open`, `deposit_to_refund`, `ending_soon`, `onboarding_incomplete` ; inconnu → 422 |
| `filter[onboarding_pending]` | booléen | TCK-2642 — l'ensemble de `GET /api/agencies/{agency}/tenant-onboarding-pending` (même règle, `TenantOnboardingChecklist::scopePending()`) ; personnel seulement, vide pour le bailleur |
| `filter[search]` | texte | TCK-2642 — référence du bail, prénom/nom et téléphone (chiffres seuls, ≥ 4) du locataire, titre et référence du bien ; chaque mot doit trouver un champ ; casse repliée (`CaseInsensitive`), accents non |
| `sort` | `-created_at`, `start_date`, `end_date`, `monthly_rent`, `attention`, `etat` | défaut : `etat`, puis `-created_at` (TCK-2642) |

<!-- TCK-2642 -->
- **La file « À traiter »** (`App\Services\Lease\LeaseAttention`, une règle SQL par motif) :
  `signature_pending` (en signature depuis plus de 3 jours), `notice_received` (préavis sur un bail
  en cours), `rent_late` (loyer échu au-delà du délai de grâce du bail, reste dû > 0),
  `late_fee_unpaid` (pénalité non réglée sur une échéance payée, bail en cours — `active`, `terminating`), `rent_review_open` (anniversaire
  passé, aucune révision depuis 12 mois), `deposit_to_refund` (terminé ou expiré, caution restante
  > 0), `ending_soon` (actif, fin dans moins de 4 mois, sans renouvellement), `onboarding_incomplete`
  (checklist ouverte depuis plus de 7 jours ; personnel seulement). ⚠ Le motif `rent_late` n'est pas
  le `filter[rent_late]` des biens, qui ne lit que l'échéance du mois.
- **`include=attention`** → `attention[]` : `{motif, since, amount?, due_date?}`, `since` et
  `due_date` en date calendaire, du plus grave au moins grave. Le filtre et la ligne lisent la même
  règle. Absent sans l'inclusion ; ce n'est pas un champ de `fields[leases]` (→ 400).
- **`include=due_summary`** → `next_due` (`{due_date, amount, status, payment_type}` de la prochaine
  échéance à venir, reste dû ; `null` sinon), `overdue_count`, `overdue_amount` (au reste dû),
  `late_fees_outstanding_amount` (pénalités de retard encore dues, y compris sur un loyer payé).
- **`include=landlord`**, **`include=agent`** → `{id, first_name, last_name, full_name}` ; le
  téléphone du bailleur pour le personnel de l'agence du bail et pour le bailleur lui-même ; celui de
  l'agent pour le seul personnel de l'agence du bail (TCK-2906).
- Fiche `GET /api/leases/{id}` seulement (TCK-2906) : **`include=maintenance_summary`** (même forme que
  celle du bien, bornée aux demandes du bail), **`include=documentsCount`** → `documents_count` (pièces
  déposées sur `lease:{id}` + documents générés : ce que l'onglet « Documents » liste),
  **`include=historyCount`** → `history_count` (entrées de `GET /api/audit-log/lease/{id}`, absent pour qui
  ne le lit pas). `next_revision_date` est toujours rendu sur la fiche.
- **`sort=attention`** : l'argent dû d'abord (`rent_late`, `late_fee_unpaid`), puis ce qui presse,
  puis l'information ; le plus ancien `since` en tête. **`sort=etat`** : en cours, en signature,
  brouillon, expiré, résilié, renouvelé.
- **`GET /api/leases/summary`** → `{a_traiter, active, onboarding_pending, ended, draft, motifs{…}}`,
  sous la portée et les paramètres de la liste ; chaque compte égale le `meta.total` de la liste
  filtrée (`filter[status]=active,terminating`, `expired,terminated,renewed`,
  `draft,pending_signature`).
- La fiche (`GET /api/leases/{lease}`) accepte les mêmes inclusions et sert `rent_review_cap_pct`.

### Booking
| Param | Type | Description |
|---|---|---|
| `filter[status]` | exact | `pending`, `confirmed`, `cancelled`, ... |
| `filter[kind]` | exact | `stay`, `application`, `offer` — la nature (TCK-2579, ADR-0102) ; liste admise (`stay,offer`) |
| `filter[property_id]` | exact | |
| `filter[customer_id]` | exact | |
| `filter[total_amount_min]` | range | |
| `filter[total_amount_max]` | range | |
| `filter[search]` | callback | TCK-2593 — référence, prénom et nom du client (casse repliée, accents non), titre du bien ; une saisie de chiffres et séparateurs (≥ 4 chiffres) cherche le téléphone de la fiche. SQL sous la portée de l'index, jamais Meilisearch |
| `sort` | `-created_at`, `start_date`, `end_date` | |

`GET /api/bookings/counts` (TCK-2593) rend `{data: {stay|application|offer: {pending, confirmed, rejected, cancelled, completed, expired}}}` sous la portée et les MÊMES filtres que l'index (`filter[managed_by]=me`, `filter[search]`…) : chaque case égale le `meta.total` de l'index filtré sur cette nature et ce statut. `include=customer` porte, pour le personnel de l'agence, `customer.phone`, `customer.pipeline_stage` et `visits_on_property` (visites terminées du client sur le bien) ; le bailleur du bien lit `customer.phone` et `customer.pipeline_stage`, pas `visits_on_property` (décision du porteur, 2026-11-11).

### Visites — `GET /api/property-visits` (TCK-2797)

Sous `fields[property_visits]`, la réponse ne porte que `id`, les clés nommées et les blocs de `include=`
(`property`, `visitor`, `agent`, `customer`). Sans `fields`, elle est entière. Le détail
(`GET /api/property-visits/{id}`) suit la même règle.

| Clé calculée | Ce qu'elle rend | Colonnes lues sans être demandées |
|---|---|---|
| `visitor_display` | la carte du visiteur `{name, phone, kind, visits_on_property}` ou `null` | aucune (`VisitReadContext`) |
| `report` | le compte rendu, `null` s'il n'est pas écrit ; clé absente hors du personnel de l'agence du bien | `reported_at`, `report_*`, `reported_by_id` |
| `abilities` | `{manage, confirm, feedback_customer, create_customer}`, au détail seulement (`confirm` : TCK-2849) | aucune |
| `can_confirm` | TCK-2849 (ADR-0112) — le lecteur peut confirmer la visite ou en proposer un autre créneau (`PropertyVisitPolicy::peutConfirmer`, bailleur au titre de `settings.owners_confirm_visits` compris) ; en liste, seulement nommée | aucune (`VisitReadContext`) |

Ces clés ne sortent que **nommées**. `PropertyVisit::buildQuery()` les retire avant spatie
(`PropertyVisitResource::FIELDS`), et un autre nom inconnu rend toujours 400. Une clé demandée n'ouvre aucun
droit : les règles de lecture de la ressource jugent chaque valeur sur la visite relue, jamais sur le `SELECT`.

### Agency
| Param | Type | Description |
|---|---|---|
| `filter[status]` | exact | `active`, `inactive` |
| `filter[is_verified]` | exact | `1` ou `0` |
| `filter[search]` | search | Recherche dans name, email, license_number |
| `sort` | `-created_at`, `name`, `founded_at` | |

### Invoice / Payout / MaintenanceRequest / Task / Document / Tag
Même pattern : `filter[status]`, `filter[search]` (selon le model), `sort`.

`MaintenanceRequest` ajoute une plage sur le créneau (TCK-2623, « mes interventions du jour ») :

| Param | Type | Description |
|---|---|---|
| `filter[scheduled_from]` / `filter[scheduled_to]` | date | `YYYY-MM-DD`, heure de Dakar, bornes incluses ; une intervention sans créneau n'entre dans aucune plage ; illisible ou liste → 422. Le périmètre reste celui de la Policy (`visibleTo`) |

`Document` ajoute la lecture d'un bien **et de ses baux** (TCK-2841, ADR-0099 amendé le 2026-11-14) :

| Param | Type | Description |
|---|---|---|
| `filter[property_with_leases]` | identifiant | les pièces du bien et de ses baux hors brouillon, passés compris ; chaque cible jugée par sa lecture (`DocumentPolicy::listableOnPropertyAndLeases`) : lisible, tous ses documents, illisible, ceux de la règle d'auteur. Prime sur la cible simple (`filter[documentable_type]` + `filter[documentable_id]`) ; un identifiant mal formé ou d'un bien introuvable ne rend rien, sans repli sur la liste des téléversements |

Chaque ligne de liste dont le porteur est un bail porte `lease: {id, reference_number, status}`, lu
sur le porteur déjà chargé pour la page (TCK-2841).

<!-- TCK-2895 -->
`Document` ajoute la **cible agence** (TCK-2895, ADR-0099 amendé le 2026-11-15) — l'arbre compté de la
même portée se lit par `GET /api/agency/document-vault` :

| Param | Type | Description |
|---|---|---|
| `filter[agency]` | `current` | les pièces des biens de l'agence du profil actif, de ses baux hors brouillon et de l'agence elle-même (`DocumentPolicy::listableOnAgency`), pour son personnel actif ; toute autre valeur, ou tout autre appelant, ne rend rien. Se combine avec `filter[documentable_type]` + `filter[documentable_id]` (un dossier de l'arbre) et les autres filtres ; la méta ajoute `generated` (le compte des générés) |
| `filter[generated]` | `1` | avec `filter[agency]=current` seulement : les générés de l'agence (contrats, états des lieux signés, quittances) en entrées du coffre (`kind`, `category`, `title`, `date`, `download_path`, `context`), paginés par le serveur ; `filter[search]` y cherche le titre, le bien et le locataire. Sans la cible agence : rien |

`filter[search]` trouve aussi une pièce par le **nom du locataire** de son bail et le **titre du bien** de
son porteur (index `carrier_tenant_name`, `carrier_property_title`), dans toute liste de documents.
La fiche d'un document (`GET /api/documents/{id}`, jamais une liste) porte `context: {property: {id,
title, neighborhood}, lease: {id, reference_number, tenant_name}|null}` pour qui lit sa cible, sinon `null`.
<!-- /TCK-2895 -->

### Conversations — `GET /api/conversations` (TCK-2630)

Ne passe **pas** par `HasQueryBuilder` : la liste est cloisonnée par
`ConversationAccess::constrainListing` et filtrée dans `ConversationController::index`
(`ListConversationsRequest` ; saisie mal formée → 422).

| Param | Type | Description |
|---|---|---|
| `archived` | `0`/`1` | les fils archivés par l'appelant au lieu des autres |
| `filter[search]` | texte | chaque mot (6 au plus) trouve le prénom ou le nom d'un membre actuel autre que l'appelant, le titre ou la référence du bien, ou le sujet ; casse repliée (`CaseInsensitive`), **accents non repliés** (« thies » ne trouve pas « Thiès ») ; moins de 2 caractères → ignoré (TCK-2630) |
| `filter[unread]` | `1`/`0` | fils ayant au moins un message non lu (même définition que `unread_count`) (TCK-2630) |
| `filter[type]` | `direct` \| `group` | (TCK-2630) |

`meta.counts {all, unread, group}` : les compteurs des puces, sur tout le cloisonné **hors
archives**, sans aucun filtre ; `unread` compte des fils, sourdine comprise — `meta.unread_total`
compte des messages, hors sourdine (TCK-2630).

`GET /api/conversations/{conversation}/context` (garde de `show`) rend `property {id, slug, title,
reference_number, price, status, cover_url}`, `lease {id, status, reference, tenant_name}`,
`maintenance {id, status, title, scheduled_at}`, chacun `null` s'il est absent ou interdit, et —
au seul personnel de l'agence du fil, sur une directe — `customer {id, full_name, stage, phone,
assigned_agent {id, name}}` ; la clé `customer` est absente pour tout autre lecteur (TCK-2630). Il rend aussi
`participants` : pour chaque membre actuel, `{user_id, relation}` — `prestataire` (avec `category`, la
catégorie de l'intervention), `locataire`, `proprietaire` ou `agent`, une seule, dans cet ordre de
priorité —, dérivé et jamais stocké, chaque relation ne se lisant que si l'appelant lit l'objet dont
elle vient (bail, intervention, bien) (`RelationsAuFil`, TCK-2748).

### Contacts de messagerie — `GET /api/conversations/contacts` (TCK-2745, TCK-2830)

Liste blanche propre (`MessagingContactController`), tout autre paramètre → 400. Le périmètre est
celui de `MessagingReach` ; aucune coordonnée n'est rendue ni cherchable.

| Param | Type | Description |
|---|---|---|
| `filter[search]` | Scout | prénom et nom seulement ; ordre de pertinence restitué |
| `filter[exclude]` | ids | personnes déjà choisies (TCK-973) |
| `filter[id]` | id | une personne précise (TCK-2589) |
| `filter[relation]` | callback | une section de « Nouvelle conversation » : `equipe`, `proprietaire`, `client`, `prestataire` (la relation rendue, après priorité), ou `autre` — ni équipe, ni propriétaire, ni client : prestataire ou sans relation (TCK-2745, TCK-2830) |
| `sort` | `first_name`, `last_name`, `-last_exchange_at` | `last_exchange_at` : le dernier échange avec l'appelant (`LastExchangeSort`) ; sans recherche ni tri, ordre alphabétique |
| `fields[users]` | `id`, `first_name`, `last_name` | |

Chaque ligne porte `relation` (une seule, priorité équipe, propriétaire, client, prestataire ; aucune
pour un simple correspondant) et sa ligne de détail en données (bien et ville du dernier échange,
rôle, nombre de biens d'un propriétaire).

### Carnet des prestataires — `GET /api/agencies/{agency}/service-providers` (TCK-592, TCK-2772, TCK-2829, TCK-2834)

| Param | Type | Description |
|---|---|---|
| `filter[collaboration_status]` | exact | le statut du couple (profil, agence de l'écran), appliqué par `scopeForAgency` ; absent : les collaborations `active` **et les invitations en attente de l'agence** (profil `draft`, collaboration `paused` avec elle, invitation `sent` de cette agence) — une collaboration `paused` d'un profil non `draft` (suspension) en est exclue (TCK-2829) |
| `filter[specialty]` | callback | un ou plusieurs métiers (OU) |
| `filter[zone]` | callback | une ou plusieurs zones de `service_areas` (OU) |
| `filter[search]` | search | `insurance_policy_id`, prénom, nom et téléphone du compte, sinon ceux de l'invitation (`metadata`), et les zones ; casse repliée ; un terme fait de chiffres cherche aussi le numéro sans séparateurs (TCK-2772) |
| `sort` | `id`, `created_at`, `status` | défaut `-created_at` |
| `include` | `user`, `agencyCollaborations`, `agencies`, `invitations` | |

`meta.zones` : les zones distinctes du carnet de l'agence (même périmètre de statuts), lues hors de la
recherche et du filtre de zone ; chaque ligne porte `response_delay_minutes` (délai médian de réponse
sur les interventions de l'agence, `null` sans mesure) et `pending_invitation_id` (TCK-2772, TCK-2371).

**Invitations à un prestataire déjà inscrit ailleurs** (TCK-2834) — au carnet **par défaut** seulement
(sans `filter[collaboration_status]`) : une ligne par profil invité (`sent`, de cette agence,
`metadata.existing_sp_other_agency`, aucune collaboration avec elle), la plus récente, construite depuis
l'**invitation seule** — `id` et `user_id` nuls, `status` `draft`, `metadata` réduit à ce que l'agence a
saisi (prénom, nom, e-mail, numéro, métiers, zones), `pending_invitation_only: true` et
`pending_invitation_id` ; `include=user` y rend `null`. Ces lignes viennent **en tête**, quel que soit
`sort`, puis les profils ; la page se découpe sur cette suite et `meta.total` compte les deux ;
`meta.zones` reçoit leurs zones. `filter[search]`, `filter[zone]`, `filter[specialty]` et
`filter[status]` (qui doit admettre `draft`) se rejugent sur l'invitation ; tout autre filtre renseigné
les écarte. Les relations incluses (`invitations`, `agencyCollaborations`, `agencies`) d'une ligne de
profil ne gardent que celles de l'agence du carnet.

### Interlocuteur du bailleur invité — `GET /api/me/owner-profiles/{owner_profile}/interlocuteur` (TCK-2838)

| Param | Type | Description |
|---|---|---|
| `fields[interlocuteur]` | liste | parmi `first_name`, `last_name`, `role` (`agent`, `agency_admin`, `agency`), `phone`, `whatsapp` ; tous sans le paramètre, un nom inconnu ignoré, une valeur en liste vaut absente (ADR-0075). `source` (`inviter` ou `agency`) est toujours rendu |

Au titulaire du profil seul (`OwnerProfilePolicy::viewInterlocutor`, 403 sinon). `{data: null}` quand
il n'y a ni nom ni numéro à montrer.

### Réglages de bail de l'agence — `GET /api/settings/lease` (TCK-2832)

Sans paramètre. À l'admin qui configure l'agence de l'appelant (`AgencyPolicy::configure`, 403 sinon) :
`{can_edit, settings: [{key, value, source, platform_value, setting_id, type, min, min_exclusive, max}]}`
pour `lease.late_fee_percent`, `lease.late_fee_grace_days`, `lease.early_termination_penalty_months`
et `lease.rent_review_max_pct`, dans cet ordre. L'écriture passe par `POST /api/settings` (portée
`agency`), le retour à la plateforme par `DELETE /api/settings/{setting_id}`.

### Notifications — `GET /api/notifications` (TCK-2633)

Filtres cumulables, traduits en SQL depuis la table `App\Domain\Notifications\NotificationClassification`
(jamais recopiée côté front) :

| Paramètre | Valeurs | Effet |
|---|---|---|
| `filter[unread]` | `1`, `true`, `0`, `false` | les non lues seulement |
| `filter[famille]` | liste : `visite,demande` ou `filter[famille][]=…` ; `demande`, `visite`, `paiement`, `retard`, `bien`, `avis`, `systeme` | une ligne à code prend la famille de son code ; une ligne sans code (ou à code hors catalogue), celle du genre de sa cible stockée (`target.kind`), sinon celle de son `type` |
| `filter[a_traiter]` | `1`, `true`, `0`, `false` | les notifications qui demandent un geste au destinataire ; une ligne sans code ne l'est jamais |

Chaque ligne porte `famille` et `a_traiter` (demandables par `fields[app_notifications]=id,famille,a_traiter,…`).
`meta.counts = {a_traiter_non_lues, par_famille: {visite: 1, …}}` porte sur les **non lues** de l'appelant, filtres
ignorés ; une famille sans non-lue est absente de `par_famille` (`{}` si aucune). Une valeur mal formée rend 422.

```
GET /api/notifications?filter[a_traiter]=1&filter[unread]=1
GET /api/notifications?filter[famille]=visite,demande&per_page=20
```

### Historique des paiements — `GET /api/payments/history`

Lu **à la main** par `PaymentController::history` (loyers et réservations fusionnés en PHP, plafond
de 5 000 lignes, `meta.truncated`), pas par `HasQueryBuilder` : ni `fields[…]`, ni filtre inconnu
refusé. Une valeur en liste (`filter[x][]=…`) vaut une valeur absente (ADR-0075), sauf
`filter[status]` (422).

La sélection vit dans `App\Services\Payments\PaymentHistory` (TCK-2721), que lisent **deux** routes :
cette liste, et l'export du registre `GET /api/export/payment_history?format=csv&filter[…]&sort=…`
— mêmes filtres, même tri, mêmes lignes, sans pagination (`limit` des exports : 5 000 par défaut, 10 000 au plus ; au-delà, l'en-tête
`X-Export-Truncated` porte le nombre de lignes rendues ; le fichier coupé garde les **premières** lignes du
registre dans le tri demandé : chaque source est triée en SQL sur la clé même du tri avant d'être coupée,
`date`, `amount`, `created_at`, `remaining_amount` et `days_late` compris). L'export exige `payments.export` ; le 403
passe avant le 422 d'un filtre invalide. Colonnes : `paid_at`, `payer`, `property`, `payment_type`,
`period_start`, `period_end`, `payment_method`, `amount`, `currency`, `status`, `reference`.

| Param | Type | Description |
|---|---|---|
| `filter[entity_type]` + `filter[entity_id]` | exact | `property`, `lease`, `customer`, `booking` |
| `filter[status]` | liste | `pending,late,partially_paid` — inconnu → 422 `payment.filter_status_invalid` |
| `filter[date_from]` / `filter[date_to]` | date | `YYYY-MM-DD`, heure de Dakar — un paiement encaissé, même en partie, par `paid_at` ; un autre (en attente, en retard, en échec) par `due_date`, `period_start` à défaut (une réservation : `created_at`) ; les deux bornes portent sur la même date (TCK-3194) |
| `filter[paid_from]` / `filter[paid_to]` | date | `YYYY-MM-DD`, heure de Dakar — **l'encaissé** : `paid_at` seul, borné au jour (`DayRange`), le sens de la tuile « Encaissé en <mois> » de `finance/summary` ; une échéance jamais payée n'y entre pas ; illisible → 422 (refus de TCK-2659, M1) |
| `filter[payer_id]` | exact | le client payeur : `lease_payments.payer_id`, ou le client de la réservation (TCK-2657) |
| `filter[landlord_id]` | exact | `leases.landlord_id`, ou le titulaire du bien de la réservation (TCK-2657) |
| `filter[payment_method]` | liste | `wave,cash` — inconnu → 422 `payment.filter_payment_method_invalid` (TCK-2657) |
| `filter[search]` | search | chaque mot dans : nom du payeur, titre ou référence du bien, référence du paiement ; casse repliée (`CaseInsensitive`), **accents non repliés** (TCK-2657) |
| `filter[days_late_min]` / `filter[days_late_max]` | entier ≥ 0 | échéances dues et échues seulement ; exclut les réservations (TCK-2657) |
| `include` | `payer`, `property`, `landlord`, `reminders` | `payer {id, name, phone}`, `property {id, title, reference_number}`, `landlord {id, name}` — nom inconnu ignoré (TCK-2657) ; `reminders` : `last_reminder {at, source, channel, by}` (ou `null`) et `reminders_count`, relances notées et rappels automatiques confondus, `null`/`0` sur une réservation (TCK-2658), et sur toute ligne dont le lecteur n'est ni super-admin ni personnel de l'agence du bail — la règle de `LeasePaymentPolicy::remind`, jugée ligne par ligne (vérification adverse de TCK-2658) |
| `sort` | `-date` (défaut), `amount`, `remaining_amount`, `created_at`, `days_late` | `days_late` : les lignes sans retard en dernier, dans les deux sens |

⚠ **`days_late` n'est émis que si la requête porte un paramètre neuf de TCK-2657** (un `include`,
un des filtres ci-dessus marqués TCK-2657, ou `sort=days_late`) : sans eux, la ligne garde sa forme
d'avant, clé pour clé. `filter[status]=pending` seul ne le rend pas. Sa valeur : un entier ≥ 1 sur
une échéance due (`pending`, `partially_paid`, `late`) échue avant aujourd'hui (heure de Dakar),
hors restitution de caution ; `null` sinon, et toujours `null` sur une réservation.

### Point du mois d'une agence — `GET /api/agencies/{agency}/finance/summary`

`period=YYYY-MM` (défaut : le mois courant, heure de Dakar ; illisible → 422
`reporting.invalid_period`). Même Policy que `finance/aging` (`reports.view_agency`). Rend
`collected {amount, count, previous_amount}`, `overdue {amount, count, leases_count, by_age
{under_8, from_8_to_30, over_30} → {count, amount}}` (à date, `as_of`), `deposits_held`,
`payouts_awaiting_approval {count, amount, landlords_count}`, `payouts_pending {count, amount}`,
`invoices_draft {count, amount}`, plus `period`, `as_of` et `currency` (TCK-2657).
`payouts_open {count, amount, landlords_count}` : l'union des deux files, au net, avec les bailleurs
distincts qui attendent (`payee_role = landlord`, un bailleur présent dans les deux files compté une
fois) — la tuile « Reversements en attente » (TCK-2720).
`overdue.never_reminded_count` : les impayés sans aucune relance, notée (`lease_payment_reminders`) ni
automatique (`metadata.reminder_*_sent_at`) (TCK-2658).

**Un total par devise, jamais une somme de deux** (P258.03, TCK-3192). Chaque montant de `finance/summary`, de
`finance/aging` et de `meta.totals` de `payments/history` est dans `currency`, la devise de l'agence (pour un lecteur
sans agence : la plus fréquente de sa sélection). Si une autre devise porte un montant, `other_currencies: [{currency,
…les mêmes montants}]` suit au même niveau, sans conversion ; sinon la clé est absente. Les `count` portent sur toutes
les devises. `deposits_held` de la synthèse étant un nombre, ses autres devises sont dans
`deposits_held_other_currencies` (toujours présent).

### Relances d'une échéance — `GET|POST /api/lease-payments/{payment}/reminders`

Personnel de l'agence du bail seulement (`LeasePaymentPolicy::remind`). `POST {channel: whatsapp|call,
note?}` **note** une relance faite depuis le téléphone de l'agence — rien n'est envoyé (ADR-0105) ;
409 `lease_payment.not_overdue` hors d'une échéance due, non soldée et échue. `GET` rend toutes les
relances, de la plus récente à la plus ancienne : `{at, source: manual|automatic, channel, by {id,
name}, note, milestone}` — sans pagination ni filtre (TCK-2658).

### Grand livre des commissions — `GET /api/commissions` (TCK-595, TCK-2661)

Périmètre : `CommissionEntry::visibleTo` (l'agent ses lignes, `reports.view_agency` toute l'agence).

| Param | Type | Description |
|---|---|---|
| `filter[status]`, `filter[beneficiary_id]`, `filter[lease_id]`, `filter[origin]` | exact | |
| `filter[earned_from]` / `filter[earned_to]` | date | `YYYY-MM-DD`, heure de Dakar, bornes incluses ; illisible ou liste → 422 (TCK-2661) |
| `filter[paid_from]` / `filter[paid_to]` | date | idem sur `paid_at` ; une ligne non payée n'entre dans aucune plage (TCK-2661) |
| `include` | `lease`, `beneficiary`, `lease.property`, `lease.tenant` | `lease.property` ajoute `lease.property {id, title, quarter}` (TCK-2661) ; `lease.tenant` ajoute `lease.tenant {id, name}`, le client du bail (TCK-2867) |
| `sort` | `-earned_at` (défaut), `amount`, `paid_at`, `id` | |

`GET /api/commissions/summary?month=YYYY-MM&year=YYYY` (défaut : le mois courant de Dakar et son
année) rend, par bénéficiaire du même périmètre, `beneficiary {id, name}`, `due_amount`, `due_count`,
`oldest_due_earned_at`, `paid_month`, `paid_year`, `last_paid {at, method}` — le plus dû d'abord ;
`meta {month, year}` (TCK-2661).

### Mises en avant de l'espace — `GET /api/credits/boosts`, `GET /api/credits/suggestions` (TCK-2663)

Hors `HasQueryBuilder`, forme fixe comme `GET /api/credits` : même autorisation (`boost.spend` sur
l'espace actif, 403 avant 422), même 422 `credits.no_space` hors d'un espace (TCK-2663).

| Param | Type | Description |
|---|---|---|
| `filter[status]` | `active` \| `ended` | `active` : en cours ou en pause ; `ended` : terminé, annulé ou remboursé ; absent : en cours, plus terminé depuis 30 jours (TCK-2663) |
| `filter[id]` | entier | un boost de l'espace ; celui d'un autre espace rend une liste vide (TCK-2663) |
| `per_page` | 1 à 50 | défaut 20 ; tri fixe : en cours d'abord, puis le plus récemment terminé (TCK-2663) |

Chaque ligne porte `property {id, title, main_photo_url, quarter}` et `measures {impressions, clicks,
contacts, visits}`, mesurées de `starts_at` à `ended_at` (ou maintenant) : des comptes, aucune donnée
du demandeur ; `contacts` compte tous les canaux (TCK-2663). `GET /api/credits/suggestions?limit=N`
(1 à 10, défaut 10) : les biens publics de l'espace sans contact depuis 30 jours ni boost en cours,
du moins vu au plus vu, `{…property, views_count, last_contact_at}` et `meta.total` (TCK-2663).

Chaque ligne porte aussi `views_7d` et `views_prev_7d` : les vues de la fiche (`property_daily_views`,
ADR-0117) des sept derniers jours de la mise en avant — de `max(jour du début, jour de fin − 6)` au jour
de `ended_at`, ou à aujourd'hui si elle court — et des sept jours qui précèdent le jour du début ; jours
UTC, `0` sans vue. `views_7d` couvre moins de 7 jours quand la mise en avant est plus courte (une
Remontée : 1 jour) ; `views_prev_7d` en couvre toujours 7 (TCK-2923).

`GET /api/agencies/{agency}/properties/most-viewed?limit=N` (1 à 12, défaut 6) : les biens publics
(`publicPortfolio`) de l'agence vus ce mois civil, du plus vu au moins vu (égalité : le plus récent),
`{id, title, reference_number, main_photo_url, price, currency, contract_type, rent_period,
views_month}`. Forme fixe ; à qui peut écrire la vitrine (`AgencyPolicy::configure`, 403 avant 422)
(TCK-2923).

`GET /api/credits/lots` : les lots qu'on ne peut plus dépenser, de l'espace actif, le plus récent d'abord ; même
autorisation que `GET /api/credits` (TCK-2924).

| Param | Type | Description |
|---|---|---|
| `filter[state]` | `spent` \| `expired` | `spent` : vidé sans mouvement `expire` ; `expired` : soldé par un mouvement `expire`, ou échu avec un reste pas encore balayé ; absent : les deux ; autre valeur → 422 (TCK-2924) |
| `fields[credit_lots]` | liste | `id, origin, initial_amount, remaining_amount, expires_at, reason, created_at` ; chaque ligne porte aussi `state` (TCK-2924) |
| `per_page` | 1 à 50 | défaut 20 (TCK-2924) |

`GET /api/credits/boosts/report?days=7|30|90` (défaut 30 ; autre valeur → 422) : `data.days[]` — chaque jour UTC de la
période, aujourd'hui compris, `{date, impressions, clicks, views}`, 0 sans mesure ; `views` = les vues de fiche d'un
bien un jour où l'une de ses mises en avant courait, une fois par bien et par jour — et `data.boosts[]` : chaque mise
en avant qui a couru dans la période, `{id, kind, variant, status, starts_at, ended_at, property, impressions, clicks,
views}` totalisés sur la période ; `meta {days, from, to}`. Forme fixe ; même autorisation que `GET /api/credits`
(TCK-2924).

### Équipe de l'agence — `GET /api/users`, chemin d'agence (TCK-2665)

| Param | Type | Description |
|---|---|---|
| `filter[role]` | liste | `agent,agency_admin` — un membre qui tient l'un des rôles ; une seule valeur garde son sens d'avant ; la console super-admin reste à une valeur (TCK-2665) |
| `include` | `team_summary` | ajoute à chaque membre `properties_followed_count`, `current_absence {starts_at, ends_at, substitute {id, name}}` ou `null`, `joined_at` (premier profil du membre dans l'agence, supprimés compris) et, pour un lecteur qui tient `payouts.approve` ou `reports.view_agency`, `commissions_due_amount` — clé absente pour les autres (TCK-2665) |

`meta.counts {agent, agency_admin, owner, absent}` est toujours rendu sur le chemin d'agence : les
comptes de la liste et de ses autres filtres, **hors** `filter[role]` — ce sont les pastilles (TCK-2665).

### Invitations — `GET /api/invitations`, `DELETE /api/invitations/expired` (TCK-2665)

| Param | Type | Description |
|---|---|---|
| `filter[customer_id]` | liste d'entiers | les invitations de locataire de ces fiches client ; valeur non numérique → liste vide (TCK-2665) |
| `filter[expired]` | `1` / `0` | expirées au sens de la purge et d'`is_expired` (`expired`, ou `sent` dont `expires_at` est passé) ou non ; autre valeur → liste vide. L'écran Équipe lit « En cours » par `status=sent&expired=0` et « Expirées » par `status=sent,expired&expired=1` : le nombre de « Tout effacer » est ce qui part (vérification de TCK-2668, D6) |

`DELETE /api/invitations/expired?filter[role]=agent,agency_admin` supprime les invitations expirées
(`expired`, ou `sent` dont `expires_at` est passé) de l'agence active, des rôles nommés — exigés et
connus, sinon 422. `team.invite` (403 avant 422) et second facteur de l'admin (`ProtectedActions`).
Rend `{deleted: n}`, journalise le nombre et les rôles, jamais une adresse (TCK-2665).

Une invitation née d'une fiche client porte `abilities: {resend, revoke}` quand la sélection lit
`agency_id`, `invited_by`, `invitable_type` et `invitable_id` : l'émetteur qui peut encore inviter ce
client la relance et l'annule sans `team.invite` (`InvitationPolicy`, vérification de TCK-2668, D1).

---

### Carnet des bailleurs — `GET /api/owners` ; boîte des demandes de contact — `GET /api/contact-leads`

| Param | Type | Description |
|---|---|---|
| `sort` (`/api/owners`) | `id`, `created_at`, `status`, `name`, `remaining_to_pay`, `last_payout_at` | TCK-2910 — `last_payout_at` : la date du dernier reversement versé au bailleur dans l'agence du profil (la colonne de la ligne), jamais payé en dernier dans les deux sens ; hors lecteur du relevé (`payouts.create`), range par id seulement (`OwnerLastPayoutSort`) |
| `include` (`/api/contact-leads`) | `property`, `recipient`, `property.address` | TCK-2884 — `property.address` : le quartier du bien demandé ; la ressource n'en émet que `neighborhood` |

### Console plateforme — `GET /api/admin/…` (ADR-0142, TCK-3034 → TCK-3089)

Les listes de la console passent par `spatie/laravel-query-builder` quand le modèle le porte ; les autres sont
validées en liste blanche par leur FormRequest (une valeur hors liste rend 422, sauf mention).

| Ressource | Filtres / tris / inclusions ajoutés par la refonte | Voie |
|---|---|---|
| `GET /api/admin/audit` | `filter[family]` (`accounts`, `money`, `settings`, `account_consultation`, `moderation`, `radar`, `platform`), `filter[impersonated]`, `filter[subject_type]` (clé stable `agency`, `user`… ou recherche partielle) — à côté de `log_name`, `event`, `causer_id`, `causer_type`, `subject_id`, `date_from`, `date_to`, `sensitive` ; `include=causer,subject` ; `sort=created_at\|event` (TCK-3077) | spatie |
| `GET /api/admin/privacy-requests` | `filter[due_within]` (1 à 30 jours civils, heure de Dakar, échéances dépassées comprises ; une valeur non entière est ignorée) (TCK-3081) | spatie |
| `GET /api/admin/radar/listings` | `filter[discovered_by_run_id]`, `filter[search]`, `filter[target_id]`, `filter[source_gone]=1` ; `sort=source_gone_at` (TCK-3064) | spatie |
| `GET /api/admin/radar/advertisers` | `filter[queue]` (`replied`, `to_contact`, `follow_up`, `consented`, `left_to_operator`, `awaiting` ; une file inconnue ne rend rien) (TCK-3060) | spatie |
| `GET /api/admin/radar/crawl/sources`, `GET /api/admin/radar/targets` | `include=yield` (sources), `include=funnel` (cibles) — calculés par le contrôleur, pas des relations (TCK-3064) | spatie |
| `GET /api/admin/geo/neighborhoods` | `filter[photo]=none`, `filter[text]=none`, ajoutés aux filtres déclarés du modèle pour la seule console (TCK-3056) | spatie |
| `GET /api/admin/announcements` | `include=dismissalsCount` (TCK-3054) | spatie |
| `GET /api/admin/properties` | filtres de bien, plus `filter[trust]` (`hold`, `reported`, `duplicate`, `pending_review`) ; `-updated_at` par défaut ; `include=mainPhoto` sert `main_photo_url` (conversion `thumbnail`, photos de la page en une requête ; clé absente sans l'inclusion) (TCK-3053) | spatie + filtre du contrôleur |
| `GET /api/admin/alert-triggers` | `filter[family]`, `filter[state]` (`to_see`, `seen`, `resolved`), `filter[event]`, `filter[since]` ; `sort=±triggered_at` ; `include=deliveries,acknowledgedBy` ; `per_page` ≤ 100 (TCK-3034) | FormRequest |
| `GET /api/admin/conversation-reports` | `filter[status]` (`open`, `handled`), `filter[reason]`, `filter[agency_id]` ; `sort=oldest\|-latest` (TCK-3051) | FormRequest |
| `GET /api/admin/moderation/dossiers` | `filter[type]`, `filter[source]`, `filter[status]`, `filter[agency_id]` ; `sort=oldest\|-oldest\|flagged\|suspicious` (TCK-3050) | FormRequest |
| `GET /api/admin/referentials/proposals`, `GET /api/admin/tags` | `filter[kind]` ; tags : `filter[status]`, `filter[search]` (TCK-3056) | FormRequest |
| `GET /api/admin/kyc`, `GET /api/admin/agency-upgrade-requests` | `filter[expiring_within]` (1 à 90 jours) ; `filter[kyc_state]` (`pending`, `submitted`, `rejected`, `verified`, `expiring`) (TCK-3080) | validés, puis traduits |
| `GET /api/admin/agencies`, `GET /api/admin/users` | agences : `filter[kyc]`, `filter[upgrade]`, `filter[plan]`, `filter[trial_ending]`, tris d'attention ; utilisateurs : `filter[state]`, `filter[viewed_by_me]` (TCK-3080, TCK-3081) | lus par le contrôleur |
| `GET /api/admin/subscriptions`, `payments`, `boosts`, `credit-wallets`, `integrations`, `jobs/failed/groups` | cf. [features.md § 2.9, console](features.md#29-administration--configuration) | FormRequest |

## Architecture interne

Tous les models héritent du trait `HasQueryBuilder` via `AbstractModel`. Chaque model déclare :

```php
protected static array $requestFilterable = [/* filtres exacts */];
protected static array $requestFilterablePartial = [/* filtres LIKE */];
protected static array $requestRangeFilters = [/* champs avec _min/_max */];
protected static array $requestSearchFields = [/* champs pour filter[search] */];
protected static array $requestSortable = [/* champs triables */];
protected static array $requestLoadable = [/* relations via include= */];
protected static array $requestCountable = [/* relations via include=XCount */];
protected static array $queryFields = [/* colonnes via fields[table]= */];
```

Dans les controllers, le pattern est :

```php
// 1. Base query avec contrôle d'accès (business logic)
$base = Property::query();
if (!$user->hasRole(['admin', 'super_admin'])) {
    $base->where('user_id', $user->id);
}

// 2. Spatie prend la main pour les filtres/tri/champs frontend
$paginator = Property::buildQuery($base, $request)
    ->defaultSort('-created_at')
    ->paginate();
```
