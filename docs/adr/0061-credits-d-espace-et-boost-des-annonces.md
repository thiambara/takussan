# ADR-0061 — Les crédits appartiennent à l'espace, se tiennent en lots datés, et paient trois boosts ; la vedette passe par des emplacements tournants et des places réservées en tête de la première page

- **Statut** : Accepté
- **Amendé le 2026-12-25** : le statut « Loué » rembourse, un bail signé non (§ 8) (cf. le dernier amendement)
- **Date** : 2026-10-12
- **Tickets** : [TCK-633](../backlog/tickets/done/TCK-633-lot-retours-porteur-publication-recherche-boost.md),
  [TCK-942](../backlog/tickets/done/TCK-942-remboursement-d-une-vedette-prolongee-par-tranche.md) (amendement du 2026-10-18)
- **Amendement du 2026-10-18** (piste P24.05) : le remboursement d'une Vedette prolongée rend les
  jours restants tranche par tranche, en partant des plus tardifs. Voir
  [§ Amendement du 2026-10-18](#amendement-du-2026-10-18--le-remboursement-dune-vedette-prolongée-p2405).
- **Amendement du 2026-11-16** ([TCK-2525](../backlog/tickets/done/TCK-2525-mise-en-avant-d-agence-vendue-en-credits.md)) :
  la place « Mise en avant » de l'annuaire se vend en crédits ; tous ses paramètres sont des réglages.
  Amende aussi ADR-0092 § 4 et § 6. Voir
  [§ Amendement du 2026-11-16](#amendement-du-2026-11-16-tck-2525--la-mise-en-avant-dune-agence-se-vend-en-crédits).
- **Amendement du 2026-11-16** ([TCK-2569](../backlog/tickets/done/TCK-2569-impressions-des-emplacements-non-affiches.md)) :
  une impression se compte quand le navigateur déclare avoir **affiché** l'emplacement, plus quand
  l'API le sert. Amende § 10 et l'amendement du 2026-11-09. Voir
  [§ Amendement du 2026-11-16 (TCK-2569)](#amendement-du-2026-11-16-tck-2569--limpression-est-déclarée-par-laffichage).

## Contexte

Relu sur `dev` le 2026-10-11 :

- **Aucune notion de crédit, de portefeuille ni de boost.** La seule mise en avant est le booléen
  `properties.featured` : sans date de fin ni payeur, écrit par le seul super-admin au travers du
  PATCH générique du bien (`UpdatePropertyRequest`, `prohibitedIf(! isSuperAdmin())`), **sans aucun
  écran** pour le faire.
- **Son effet est partiel.** La liste publique et la recherche à requête vide trient
  `featured DESC, published_at DESC` (`PublicPropertyController`, `PropertySearchService`) ; dès
  qu'un mot est tapé, le tri est vide et la pertinence décide seule — un bien « mis en avant »
  n'y gagne rien. L'accueil (`HomepageDiscoveryService::ranked()`) les remonte dans toutes ses
  rangées.
- **Rien ne s'achète sur la plateforme pour son compte.** `PaymentGatewayService::PAYABLES` ne
  connaît que les acomptes, les loyers et les factures d'agence ; l'abonnement se paie hors ligne
  (TCK-222). `features.md` §1.12 annonçait une monétisation future « pay-per-listing ».

Le **2026-10-11**, le porteur a demandé un boost payant en crédits, achetés ou offerts, avec un
nombre élevé offert à chaque nouvel utilisateur au lancement, et sa gestion dans le super-admin.
Les arbitrages ci-dessous ont été tranchés avec lui le 2026-10-12 (D5, D6, D12 à D16 de la
conception), puis complétés le même jour par les places réservées (§7).

## Décision

**Les crédits appartiennent à l'espace (l'agence), se tiennent en lots datés inscrits à un registre
qu'on ne réécrit jamais, et paient trois produits : la Remontée, la Vedette et le Badge. La Vedette
achète un tour dans des emplacements « Sponsorisé » tournants, et une chance d'occuper l'une des
places réservées en tête de la première page ; au-delà, l'ordre des résultats ne change pas.**

### 1. Le solde est celui de l'espace

- Un particulier est seul dans son espace : le solde est le sien. Une agence `standard` a **un**
  solde commun ; dépenser exige la capacité **`boost.spend`**, que le rôle système `agency_admin`
  reçoit avec les autres capacités assignables, et que l'agent n'a pas par défaut.
- Un agent qui quitte l'agence n'emporte rien : le bien boosté et la dépense sont ceux de l'agence.

### 2. Un registre en lots, jamais réécrit

- **`credit_lots`** — une entrée de crédits : espace, origine (`welcome`, `admin_grant`, `refund`,
  puis `purchase` en phase 2), montant initial, **montant restant**, date d'expiration (nulle pour un
  achat), auteur et motif s'il s'agit d'un octroi manuel, date du préavis d'expiration envoyé.
- **`credit_movements`** — chaque mouvement, signé (`grant`, `spend`, `refund`, `expire`,
  `admin_debit`), rattaché à son lot et, s'il y a lieu, au boost. **Insertion seule** : une erreur se
  corrige par un mouvement de sens contraire, jamais par une mise à jour.
- **Invariant** : pour chaque lot, montant initial + somme de ses mouvements négatifs = montant restant.
  Le solde de l'espace est la somme des restants des lots non expirés.
- **Ordre de consommation** : les lots qui expirent le plus tôt d'abord, les lots sans expiration en
  dernier, puis par ancienneté. Une dépense qui couvre plusieurs lots écrit un mouvement par lot.
- **Concurrence** : toute dépense verrouille d'abord **la ligne de l'agence**
  (`lockForUpdate()->firstOrFail()`), puis lit les lots — le verrou sur un agrégat est refusé par
  PostgreSQL et ne fermerait pas la course (CLAUDE.md, piège n°2).
- Les crédits sont des **entiers**. Ils ne passent jamais par la règle ×100 des montants : ce ne
  sont pas des montants. La phase 2 (achat) l'appliquera au **prix** du pack, pas aux crédits.

### 3. L'offre de bienvenue, une fois par espace et une fois par numéro vérifié

- Elle est versée **au titulaire de l'espace** (`primary_admin_id`), **une seule fois par espace et
  une seule fois par numéro vérifié** : au moment où l'espace naît si le numéro l'est déjà, sinon au
  moment où il le devient. Changer de numéro principal puis le faire vérifier ne re-crédite pas
  l'espace ; un numéro ne fait pas gagner deux espaces. Les deux unicités sont des index de
  `credit_welcome_grants` (`agency_id`, `phone_hash`).
- Le registre **`credit_welcome_grants`** retient l'empreinte HMAC du numéro (comme
  `alert_subscribers.contact_hash`) : il survit à l'anonymisation d'un compte supprimé, qui efface le
  numéro, et empêche qu'un même numéro fasse naître des crédits deux fois. Comme un numéro vérifié
  n'appartient qu'à un compte (TCK-589), multiplier les comptes ne multiplie pas l'offre.
- Montant et validité sont des **réglages** (§6), lus au moment de l'octroi.

### 4. Les crédits offerts expirent ; les crédits achetés, jamais

- Un lot `welcome`, `admin_grant` ou `refund` porte une date d'expiration. La tâche planifiée
  l'expire (mouvement `expire` du restant) et, **une fois**, prévient l'espace quelques jours avant
  (réglage).
- Un remboursement se répartit **par lot d'origine**, au prorata de ce que chaque lot a fourni au
  boost remboursé. Chaque part devient un lot `refund` qui **hérite de l'expiration de SON lot
  d'origine** — nulle pour un lot acheté. Ainsi un remboursement ne prolonge jamais un crédit
  offert, et ne fait jamais expirer un crédit acheté.
- Une part dont le lot d'origine a **déjà expiré n'est pas rendue** : rien ne ressuscite.
  `refunded_credits` ne compte que ce qui est réellement rendu ; si rien ne l'est, le boost n'est pas
  `refunded` et la notification ne parle pas de remboursement ; si une partie seulement l'est, elle
  dit le nombre rendu et le nombre perdu parce qu'expiré.
- Arrondi : le prorata est borné à ce que le boost a payé, puis réparti par plus forts restes. La
  somme des parts ne dépasse donc jamais ni le prorata ni le payé, et aucune part ne dépasse ce que
  son lot a fourni.

### 5. Trois produits, un catalogue

Le catalogue **`boost_products`** (genre, durée, variante de badge, prix en crédits, actif, ordre)
se règle dans le super-admin. **Le prix et la durée sont figés sur le boost à l'achat** : modifier le
catalogue ne touche pas un boost déjà acheté. Le front possède les libellés (principe 5) : un
produit se nomme par son genre, sa durée et sa variante.

| Genre | Effet | Règles |
|---|---|---|
| **Remontée** (`bump`) | Le bien repasse en tête du tri par récence. | Ponctuelle, jamais remboursée. Au plus une par bien et par délai réglé (24 h par défaut). |
| **Vedette** (`featured`) | Le bien entre dans la rotation des emplacements « Sponsorisé » et la rangée vedette de l'accueil, avec un badge, pour une durée. | Pas de cumul : en racheter une prolonge la date de fin. |
| **Badge** (`badge`) | « Urgent » ou « Prix en baisse » sur l'annonce, pour une durée. Aucun effet de rang. | Un seul actif par bien ; un nouveau remplace l'ancien, sans remboursement. |

Les boosts vivent dans **`property_boosts`** (bien, espace, produit, genre, variante, prix et durée
figés, début, fin, statut `active | paused | ended | cancelled | refunded`, secondes restantes à la
pause, auteur de l'achat ou de l'offre). Le bien porte les colonnes que la recherche lit :
**`ranked_at`** (date de tri par récence : la publication, ou la dernière remontée),
**`sponsored_until`**, **`badge`** et **`badge_until`**.

`featured` **cesse d'être une saisie** : il devient l'état dérivé « une Vedette est active », tenu
par le cycle de vie du boost, et plus aucune requête ne l'écrit. Le filtre public `featured=true`,
le badge « Mis en avant » et la rangée vedette continuent de le lire. Une mise en avant gratuite du
super-admin est **une Vedette offerte** (prix 0, auteur noté, aucun mouvement de crédit) : elle
laisse une trace et une fin, ce que le booléen ne faisait pas.

### 6. Réglages

Clés ajoutées à `EditablePlatformSettings`, avec ces défauts validés le 2026-10-12 :

| Clé | Défaut |
|---|---|
| `credits.welcome_amount` | 500 |
| `credits.welcome_validity_days` | 180 |
| `credits.expiry_notice_days` | 7 |
| `boost.bump_cooldown_hours` | 24 |
| `boost.sponsored_slots_per_page` | 3 |
| `boost.reserved_top_results` | 2 |

Catalogue initial : Remontée 5 · Vedette 7 / 15 / 30 jours : 20 / 35 / 60 · Badge 7 jours : 10.

### 7. La vedette achète un tour et, en première page, une place réservée

- **Les résultats organiques ne lisent plus `featured`.** Le tri par défaut devient `ranked_at DESC`
  (liste, recherche à requête vide, rangées de l'accueil) ; avec un mot, la pertinence décide, comme
  aujourd'hui.
- **En tête de chaque page** de résultats, jusqu'à N emplacements « Sponsorisé » (réglage) sont tirés
  parmi les biens **en vedette active qui satisfont les mêmes filtres** : une seconde requête
  Meilisearch, mêmes filtres plus `is_sponsored = true`, ne rapatrie que des identifiants.
- **La rotation est déterministe** : la liste est mélangée par une graine faite des filtres
  normalisés et de l'heure courante, et la page *p* en prend la tranche *p* (en bouclant). Deux
  visiteurs voient la même chose dans la même heure — la page reste cacheable — et chaque bien en
  vedette passe à son tour.
- Les emplacements sortent dans un champ **`sponsored`** de la réponse, **hors** pagination et hors
  `total`. Un bien sponsorisé garde sa place organique en dessous.
- La rangée vedette de l'accueil applique la même rotation, filtrée sur la zone de la rangée.
- **Places réservées.** En **première page seulement**, les X premiers résultats (réglage
  `boost.reserved_top_results`, 0 pour désactiver) vont aux biens en vedette active qui satisfont la
  recherche, **dans l'ordre organique** : les plus pertinents avec un mot, les plus récents
  (`ranked_at`) sans. Un bien déjà servi dans un emplacement de la même page n'y entre pas. S'il y a
  moins de X vedettes éligibles, les places restantes reviennent aux résultats organiques.
- Une place réservée **porte le badge « En vedette »** : un résultat payé ne se présente jamais comme
  un résultat organique. Elle compte dans la pagination et dans `total` (c'est un résultat de la
  recherche, avancé), et le bien n'apparaît pas une seconde fois plus bas dans la page 1 ni dans les
  suivantes.
- Les deux réglages composent les stratégies sans redéploiement : emplacements seuls (X = 0), vedettes
  en tête seules (N = 0), ou les deux. Défaut validé : N = 3, X = 2 — six places payées auraient
  rempli tout le premier écran mobile.

Pourquoi pas « toutes les vedettes d'abord » : avec une offre de bienvenue généreuse, une large part
des annonces sera en vedette ; les trier toutes en tête rendrait le boost sans effet et enterrerait
les autres annonces. Les places réservées en sont la version **bornée** : X places, une seule page. Pourquoi pas un simple départage : il ne se verrait pas, et ne se vendrait pas.

### 8. Un boost suit la vie du bien

- **Le bien quitte la surface publique** (dépublié, mis en pause, agence suspendue) : les Vedettes et
  Badges actifs passent `paused`, avec leurs secondes restantes. **Il y revient** : ils reprennent
  avec ce qui restait.
- **Le bien est loué, vendu, ou supprimé par l'annonceur** : le boost est `refunded` ; les jours
  pleins restants sont rendus au prorata du prix figé, en un lot `refund` par lot d'origine (§4).
  Pour une Vedette prolongée, le prorata se calcule **tranche par tranche**
  ([§ Amendement du 2026-10-18](#amendement-du-2026-10-18--le-remboursement-dune-vedette-prolongée-p2405)).
- **Le bien est retiré par la modération** (verrou plateforme, décision de signalement « masquer » ou
  « retirer ») : le boost est `ended` **sans** remboursement — les crédits ne paient pas une annonce
  frauduleuse. Le super-admin peut rembourser à la main.
- Remontée et Badge ne sont jamais remboursés automatiquement.

### 9. Une tâche planifiée, unique

`boosts:tick` (toutes les 5 minutes) termine les boosts échus, tient `featured`, `sponsored_until`,
`badge` à jour et réindexe les biens touchés, expire les lots échus et envoie les préavis. Elle est
**idempotente** : deux passages qui se recouvrent ne débitent, n'expirent ni ne notifient deux fois.

### 10. Mesure

Les impressions d'un emplacement sponsorisé sont comptées par boost et par jour (compteur en cache,
vidé par la tâche dans `property_boost_daily_stats`) ; un clic est une vue de la fiche arrivée par
un lien d'emplacement (`src=sponsored`). Le super-admin lit le taux de clic des emplacements.

### 11. Phase 2 : l'achat

L'achat de packs par Wave ou Orange Money **n'est pas dans ce lot**. Il ajoutera un payable
`CreditPurchase` à `PAYABLES`, sur l'intégration globale de la plateforme, appliquera la règle ×100
au prix, et créera un lot `purchase` sans expiration. Le registre est conçu pour l'accueillir sans
migration de ses tables.

## Conséquences

- **Le classement public change pour tous.** Les biens aujourd'hui `featured` perdent leur place de
  tête dans la liste organique et la gagnent dans les emplacements. Les seeders qui posent `featured`
  posent désormais une Vedette offerte.
- **Le booléen `featured` n'a plus d'écrivain direct.** Toute écriture hors du cycle de vie du boost
  est un défaut ; le PATCH du bien le refuse pour tout le monde.
- **Deux requêtes Meilisearch par page de résultats** au lieu d'une (la seconde ne rapatrie que des
  identifiants), et une troisième en première page pour les places réservées ; la pagination
  organique doit soustraire les biens avancés pour ne pas les servir deux fois.
- **Un registre en insertion seule** coûte une table de plus et interdit la correction en place :
  c'est le prix d'un solde qu'on peut toujours reconstituer et justifier ligne à ligne.
- **L'expiration crée une obligation d'information** : prévenir avant, et montrer la date de chaque
  lot sur la page « Crédits ».
- **La comparaison avec le taux de clic organique n'est pas mesurée** : elle exigerait de compter
  l'impression de chaque résultat. Hors de ce lot.

## Application

À écrire par TCK-633 au moment de l'implémentation : les tests de l'invariant des lots, de la
consommation par expiration croissante, de la course de deux dépenses simultanées sur un solde
juste, de l'unicité de l'offre par numéro (compte supprimé compris), de la rotation (même page, même
heure, même tirage ; toutes les vedettes servies sur un cycle), des places réservées (première page
seulement, ordre organique, pas de doublon avec les emplacements ni plus bas, badge, X = 0 inerte), de la pause et du remboursement au
prorata, et de l'idempotence de `boosts:tick` ; et la mise à jour de `docs/models-spec.md` pour les
six tables.

## Amendement du 2026-10-18 — le remboursement d'une Vedette prolongée (P24.05)

Décision du porteur du 2026-10-18, sur la piste P24.05 du
[fichier de pistes](../plans/2026-10-15-pistes-d-amelioration.md). **Cet amendement ne change aucun
code** : l'implémenteur des pistes l'applique dans un ticket.

**Ce qui était faux.** Une prolongation additionne prix et durée sur la même ligne, et le
remboursement du § 8 rend `prix cumulé × jours pleins restants / durée cumulée`. Le prix est ainsi
étalé sur toute la durée, alors que les jours payés sont au bout. Mesuré le 2026-10-15 : une
Vedette offerte de 30 jours, puis une Vedette de 7 jours achetée 20 crédits, ne rend que 6 crédits
quand le bien est loué au 25ᵉ jour, alors que les 7 jours payés restent entiers. Le cas inverse
(achetée, puis offerte) rend plus que les jours payés restants.

**La règle.**

- Chaque achat ou offre d'une Vedette est une **tranche** : son prix figé, sa durée, et son rang
  dans l'ordre d'achat. Une prolongation ajoute une tranche ; elle ne réécrit pas la première.
- Au remboursement, les jours pleins restants sont pris **en partant des plus tardifs** : la
  dernière tranche d'abord, puis la précédente. Chaque jour rendu l'est **au prix de la tranche
  qui l'a acheté** (`prix de la tranche × jours rendus de la tranche / durée de la tranche`, arrondi
  à l'entier inférieur, comme aujourd'hui). Une tranche offerte ne rend rien.
- Le reste du § 8 ne change pas : un lot `refund` par lot d'origine, aucun remboursement sur
  décision de modération, ni Remontée ni Badge.
- **Reprise** : une Vedette déjà prolongée devient une tranche unique, au prix et à la durée
  cumulés. Aucune donnée de production n'existe : l'API n'a jamais servi en production.

**Gardes** : un test « offerte puis achetée » (les jours payés restants sont rendus en entier) et un
test « achetée puis offerte » (seuls les jours payés restants sont rendus).

**Application** (2026-10-18, [TCK-942](../backlog/tickets/done/TCK-942-remboursement-d-une-vedette-prolongee-par-tranche.md)).
Les mouvements de crédits ne suffisaient pas à reconstituer les tranches : un `spend` ne porte ni
durée ni offre, et une tranche offerte n'en écrit aucun. Les tranches vivent donc dans
`property_boost_tranches` ([models-spec § 100](../models-spec.md#100-propertyboosttranche-)) ; la
ligne `property_boosts` garde le cumul, qu'affichent la ressource et la console. La reprise se fait
**à la lecture**, sans remplissage par la migration : un boost sans tranche est sa tranche unique, et
une prolongation écrit d'abord cette tranche de reprise. `tests/Feature/Boost/FeaturedExtensionRefundTest.php`
porte les gardes.


## Amendement du 2026-11-09 — les emplacements s'espacent et ne doublent plus un résultat (TCK-2500)

**Ce qui change dans le § 7.** Les emplacements « Sponsorisé » ne forment plus une rangée en tête de
page : l'audit UX du site public (famille 1, [01-site-public.md](../qa/audit-ux-2026-11/01-site-public.md))
a mesuré que trois cartes payées d'affilée remplissent le premier écran mobile avant le premier
résultat. Et la phrase « un bien sponsorisé garde sa place organique en dessous » montrait le
même bien **deux fois** sur la même page.

**La règle.**

- **Un emplacement en tête de page, puis un toutes les dix cartes.** Chaque entrée de `sponsored`
  porte sa **`position`** (base 0) dans la suite des cartes affichées une fois les emplacements
  insérés : `0`, `11`, `22`… Le front insère à cette position, sans la recalculer.
- **Le k-ième emplacement n'est servi que si la page porte au moins k × 10 cartes** :
  `min(boost.sponsored_slots_per_page, 1 + floor(cartes / 10))`. Une page courte n'a qu'un
  emplacement, en tête ; le réglage reste le plafond (0 = aucun).
- **Jamais de doublon.** Une vedette qui figure déjà parmi les résultats organiques de la page
  n'est pas servie en emplacement : la carte organique garde sa place, et l'emplacement passe à la
  vedette suivante de la même rotation. Conséquence assumée : une petite recherche dont toutes les
  vedettes tiennent dans la page n'a plus d'emplacement — la vedette y est déjà vue.
- **Inchangé** : la rotation horaire et sa graine, `sponsored` hors pagination et hors `total`, les
  places réservées de la première page (« En vedette »), la rangée de l'accueil, et la mesure — une
  impression est comptée pour chaque emplacement **servi**, quelle que soit sa position.
- **À l'affichage (front, revue adverse de TCK-2500)** :
  - sur la première page, quand des places réservées « En vedette » ouvrent la liste, l'emplacement
    de tête (`position` 0) n'est pas inséré — sinon trois cartes payées d'affilée remplissent encore
    le premier écran, ce que l'amendement voulait empêcher ; les suivants restent à 11 et 22 ;
  - quand « Voir N biens de plus » met des pages bout à bout, un emplacement dont le bien est déjà
    affiché plus haut, organique, réservé ou sponsorisé, est retiré : « jamais de doublon » vaut pour
    ce que voit l'utilisateur, pas seulement page par page.

  Conséquence sur la mesure : un emplacement servi par l'API mais non inséré compte une impression
  qui n'a pas eu lieu. L'écart est connu ; le corriger demande que le front déclare les emplacements
  affichés, ce qui est un ticket à part.

**Gardes** : `tests/Feature/Boost/SponsoredPlacementTest.php` (tête puis tous les dix, plafond,
page courte, aucun doublon). Cinq tests Boost qui épinglaient l'ancienne inclusion
(`sponsored ⊂ organiques`) ont vu leurs fixtures déplacées vers une page qui ne porte pas la
vedette ; seule l'assertion « `slots = 10` sert toutes les vedettes » est abandonnée : elle exigeait
le doublon.

## Amendement du 2026-11-16 (TCK-2525) — la mise en avant d'une agence se vend en crédits

**Décision du porteur, 2026-11-16** : « fais comme si c'était ton app ; TOUS les paramètres de cette
section doivent être totalement configurables ». La place « Mise en avant » de l'annuaire
([ADR-0092](0092-une-agence-mise-en-avant-par-ville-gardee-par-la-base.md), offerte seulement) devient
achetable par l'agence, avec ses crédits. Chaque paramètre est un **réglage de plateforme** (§ 6),
modifiable par le super-admin dans la console, à côté de ceux du boost ; les défauts ci-dessous sont
ceux de l'implémenteur, choisis et justifiés à sa place par délégation.

**Cet amendement amende aussi ADR-0092 § 4 et § 6** : une place peut désormais être achetée (§ 6 :
« offerte seulement » tombe), et une place achetée puis remboursée à la suspension est **libérée**
(§ 4 : « sa place restant intacte » ne vaut plus que pour une place offerte, ou achetée sous la règle
« aucun remboursement »).

### Les réglages (catégorie `boost` d'`EditablePlatformSettings`)

| Clé | Défaut | Valeurs | Pourquoi ce défaut |
|---|---|---|---|
| `spotlight.sale_enabled` | `true` | oui / non | L'interrupteur de la vente : la couper ne touche ni les places achetées ni l'offre du super-admin. |
| `spotlight.price_credits` | 100 | 1 à 100 000 | Une place est **exclusive** sur une ville entière : cinq Vedettes de 7 jours (20 crédits chacune), un cinquième de l'offre de bienvenue (500). |
| `spotlight.duration_days` | 7 | 1 à 90 | La durée la plus courte du catalogue des Vedettes : une ville ne se bloque pas un mois d'un coup. |
| `spotlight.max_advance_days` | 60 | 0 à 365 | Réserver d'avance sans geler l'agenda d'une ville un an à l'avance ; 0 : la place commence tout de suite, ou pas. |
| `spotlight.when_taken` | `refuse` | `refuse` · `next_free` | Refuser est lisible et ne décide rien à la place de l'agence. `next_free` est la **file d'attente** : la place achetée commence au premier créneau libre de sa durée, dans l'horizon de réservation, et l'écran l'annonce **avant** la confirmation. |
| `spotlight.refund_on_suspension` | `prorata` | `prorata` · `full` · `none` | Les jours que l'agence a payés et que la plateforme ne sert pas lui reviennent ; `full` rend tout ; `none` ne rend rien et garde la place (ADR-0092 § 4). |
| `spotlight.offered_overlap` | `blocks` | `blocks` · `yields` | Une place offerte est une promesse de l'équipe à une agence : par défaut elle occupe la ville comme une place achetée. `yields` la fait céder devant un achat (voir plus bas). |
| `spotlight.sell_directory_wide` | `false` | oui / non | L'annuaire **sans ville** est la vitrine nationale : elle reste éditoriale (offerte) par défaut, au lieu de partir au prix d'une ville. |

Le prix et la période sont **figés sur la place à l'achat** (comme le § 5 pour un boost) : modifier un
réglage ne touche aucune place déjà achetée.

### L'achat

- **Capacité : `boost.spend`, réutilisée** — pas de capacité déclinée. C'est la même dépense du même
  portefeuille, par les mêmes personnes (§ 1) ; une seconde capacité ferait un réglage d'équipe de
  plus pour une distinction que personne n'a demandée.
- **L'espace est l'espace actif** (`WalletSpace`), jamais un identifiant du corps de la requête.
- **Une agence que l'annuaire ne montrerait pas ne peut pas acheter** : active, `standard`, visible
  dans l'annuaire, au moins un bien public — et, pour une ville, au moins un bien public dans cette
  ville. Le filtre est **celui de l'annuaire** (`PublicAgencyController`), composé, jamais recopié :
  on ne vend pas une place qui ne s'afficherait pas le jour de l'achat. (La lecture reste l'arbitre
  ensuite : ADR-0092 § 4.)
- **Concurrence.** Le verrou de l'agence (§ 2) sérialise deux achats d'une même agence, **pas** deux
  agences qui visent la même ville. Ordre : le verrou de la ligne de l'agence, puis un verrou
  consultatif transactionnel par ville (`pg_advisory_xact_lock`, que l'offre du super-admin prend
  aussi), puis l'éligibilité, le solde (refus **avant toute écriture**), le chevauchement (refus
  lisible), l'**insertion de la place dans un point de reprise**, et **le débit en dernier**. La
  contrainte d'exclusion d'ADR-0092 reste l'arbitre : si elle refuse malgré tout (un écrivain qui ne
  prend pas le verrou consultatif), le point de reprise seul est abandonné, l'achat rend le même 422,
  et aucun débit n'a été écrit. Aucun débit sans place, aucune place sans débit : une seule
  transaction.
- **Idempotence** : l'en-tête `Idempotency-Key` rejoue l'achat déjà fait (comme TCK-822) — indispensable
  sous `next_free`, où un double clic achèterait deux créneaux consécutifs.

### Le registre : le mouvement désigne la place, pas l'inverse

Le ticket demandait « une référence au mouvement de crédits » sur `agency_spotlights`. **Elle est
posée dans l'autre sens** : une dépense écrit **un mouvement par lot entamé** (§ 2), et le
remboursement au prorata a besoin du lot d'origine de chacun (§ 4). Une colonne sur la place ne
pourrait désigner qu'un seul de ces mouvements. `credit_movements` gagne donc
`agency_spotlight_id` (clé étrangère, `ON DELETE SET NULL`), protégée par le trigger d'insertion
seule exactement comme `property_boost_id` (mise à NULL admise seulement depuis l'action
référentielle). La place porte son origine (`origin` : `offered` | `purchased`), son prix figé
(`price_credits`), son acheteur (`purchased_by_id`), et, une fois libérée, `cancelled_at` et
`refunded_credits`. `granted_by_id` reste nul pour une place achetée.

Les contraintes d'exclusion d'ADR-0092 ne portent plus que sur les places **non libérées**
(`WHERE cancelled_at IS NULL`) : une place libérée garde sa ligne (l'historique, les statistiques, la
référence des mouvements) sans plus occuper la ville.

### Une place qui se perd

- **L'agence quitte le site** (statut suspendu ou inactif, ADR-0048) : selon
  `spotlight.refund_on_suspension`, chaque place **achetée**, en cours ou à venir, est libérée et
  remboursée — `prorata` : les jours pleins non servis au prix figé (`prix × jours pleins restants /
  jours de la période`, arrondi à l'entier inférieur ; une place pas encore commencée est rendue en
  entier) ; `full` : le prix entier ; `none` : rien, et la place reste (elle se cache tant que
  l'agence est suspendue et revient à la levée, ADR-0092 § 4). Le remboursement suit le § 4 : un lot
  `refund` par lot d'origine, qui en hérite l'expiration. Écrit à la transition par l'observateur de
  l'agence, rattrapé par `boosts:tick` pour une écriture de masse ; **idempotent** : la libération est
  réclamée par `UPDATE … WHERE cancelled_at IS NULL`, et seule la requête qui la réclame rembourse.
- **Le super-admin retire une place achetée** : elle est libérée et remboursée **au prorata**, quel
  que soit le réglage — un retrait de la plateforme ne confisque pas des crédits payés. Une place
  offerte se supprime comme avant.
- Une place offerte n'est jamais remboursée (elle n'a rien coûté).

### Une place offerte qui chevauche

- `blocks` (défaut) : elle occupe la ville comme une autre ; l'achat est refusé, ou (sous
  `next_free`) placé après elle.
- `yields` : l'achat la fait céder. Une place offerte qui commence **dans ou après** le début de la
  période achetée est libérée ; une place offerte déjà commencée est **écourtée** au début de la
  période achetée (sa suite éventuelle après la période achetée n'est pas recréée). Chaque cession
  est journalisée (`agency_spotlight_offer_yielded`). Une place **achetée** ne cède jamais.

### Mesure

Les statistiques des boosts du super-admin (`GET /api/admin/boost-stats`) comptent, sur la période,
les places achetées et offertes, les crédits dépensés et remboursés pour elles.

**Gardes** : `tests/Feature/Directory/AgencySpotlightPurchaseTest.php` (débit et place atomiques,
contrainte rencontrée sans débit, crédits insuffisants sans écriture, refus et `next_free`, éligibilité,
capacité, idempotence, remboursement à la suspension sous les trois règles et son idempotence, place
offerte qui cède, statistiques) et `AgencySpotlightConcurrentPurchaseTest.php` (deux achats
simultanés de la même ville par deux connexions : un seul réussit, un seul débit).

## Amendement du 2026-11-16 (TCK-2569) — l'impression est déclarée par l'affichage

**Décision du porteur du 2026-11-16, option (a).** L'amendement du 2026-11-09 laissait un écart
connu : le front n'insère pas tous les emplacements que l'API sert (tête de la première page sous
des places réservées, doublon de la suite continue), et l'impression se comptait au service. Ce
paragraphe le ferme ; il remplace, dans § 10 et dans l'amendement du 2026-11-09, « une impression
est comptée pour chaque emplacement **servi** ».

- **C'est le front qui déclare.** Une cellule d'emplacement rendue — dans la liste de `/properties`
  comme dans la rangée vedette de l'accueil — déclare son bien quand la moitié de la carte entre
  dans l'écran (`IntersectionObserver`, seuil 0,5), une fois par bien et par document. Les
  déclarations partent groupées, sans bloquer l'affichage : un lot une seconde après la première
  carte vue, ou à la sortie de la page (`keepalive`, sans identifiants, corps de formulaire pour
  rester une requête « simple » sans pré-vérification CORS). Code :
  `takussan-web/src/components/boost/impressions-affichees.ts`. Un emplacement que le front ne
  monte pas n'a pas de cellule, et ne peut donc rien déclarer.
- **L'API ne compte plus au service.** Ni la recherche (`PropertySearchService`) ni l'accueil
  (`HomepageDiscoveryService`) n'appellent plus le compteur ; le middleware `boost.impressions`
  (TCK-708) est retiré. Elle reçoit `POST /api/public/properties/sponsored-impressions`
  (`slugs[]`, au plus 24, limiteur `public-sponsored-impressions`) et rend **204 toujours** : un
  slug inconnu, un bien qui n'est pas public, un bien sans vedette active ne comptent rien et ne se
  distinguent pas. Restent en place la déduplication par visiteur et par bien sur 30 minutes
  (TCK-708) et l'exclusion des robots déclarés (TCK-792), désormais à la déclaration.
- **Limite assumée** : l'API croit la déclaration. Un appelant peut déclarer un emplacement qu'il
  n'a pas vu ; l'écart est borné par la déduplication (une impression par visiteur et par bien sur
  30 minutes), le limiteur, et le filtre « public + vedette active ». Les impressions ne sont pas
  facturées : elles mesurent, elles ne débitent rien.
- **Les statistiques passées sont gardées telles quelles**, sans réécriture. La **bascule** est le
  déploiement de TCK-2569 : avant, `property_boost_daily_stats.impressions` compte des
  emplacements **servis** ; après, des emplacements **affichés**. Les deux séries ne se comparent
  pas de part et d'autre de cette date : le taux de clic d'après la bascule est mécaniquement plus
  haut. La date réelle est celle du déploiement en préproduction, puis en production (phase F), à
  relever au moment de la promotion. **Préproduction : 2026-11-16, 23:34 Z** (promotion #1691, `ac2a32f66`) ;
  production : à la phase F.

**Gardes** : `tests/Feature/Boost/SponsoredImpressionsTest.php` (servir ne compte rien — rouge si
l'on recompte à l'émission, vérifié par ablation ; un emplacement déclaré compte une fois par
visiteur sur 30 minutes ; un bien non public ou inconnu ne compte rien et rend le même 204 —
ablation du filtre `public()`), `RobotImpressionsTest.php` (ablation de l'exclusion des robots),
`takussan-web/src/components/property/__tests__/PropertiesDiscoveryPage.impressions.test.tsx`
(emplacement de tête et doublon retirés : aucune déclaration — rouge si la déclaration part de la
réponse au lieu de la cellule) et `takussan-web/src/components/property/cards/__tests__/PropertyRow.impressions.test.tsx`.

## Amendement du 2026-12-25 — « loué » se lit du statut du bien (§ 8)

*Décisions du porteur du 2026-12-25 (« Ok, je valide tout »), piste P300.04.*

« Le bien est loué », au § 8, veut dire que son statut est « Loué ». Un bail signé seul ne rembourse rien : l'annonce peut servir à
relouer. À l'achat d'une mise en avant sur un bien sous bail en cours, l'écran prévient et propose « Loué ».
