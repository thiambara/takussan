# Glossaire du domaine

Le vocabulaire de Takussan : un terme par concept, ce qu'il **est**, l'identifiant qui le porte dans le code quand le
français et l'anglais divergent, et les mots à ne plus employer. Format et règles :
[`.agent/skills/domain-modeling/FORMAT-DU-GLOSSAIRE.md`](../.agent/skills/domain-modeling/FORMAT-DU-GLOSSAIRE.md).

**Il grandit au moment où un terme se tranche**, par `/grill-with-docs` (la compétence `domain-modeling`), jamais en
inventaire : un terme absent n'est pas un oubli à combler, c'est un terme que personne n'a encore eu besoin de
trancher. Les entrées ci-dessous sont celles que les ADR fixent déjà ; chacune cite le sien, et chaque ligne
*À éviter* s'appuie sur lui ou sur le code.

Ce fichier ne décrit pas ce que le produit fait (`docs/features.md`) ni les modèles (`docs/models-spec.md`).

## Les acteurs et le périmètre

**Agence** :
L'organisation qui gère des biens pour le compte de **Bailleurs**, et la frontière d'isolation de toute donnée : une
**Capacité** se juge toujours pour un couple (utilisateur, agence). ([ADR-0002](adr/0002-role-est-un-profil-polymorphe.md),
[ADR-0031](adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md))
_Dans le code_ : `Agency`.
_À éviter_ : tenant, locataire (au sens multi-locataire) — `tenant` désigne le **Locataire** dans le code.

**Profil** :
Ce qui fait le rôle d'une personne dans une **Agence** : un rôle est l'existence d'un profil actif, jamais une
permission attachée au compte. Une personne peut en avoir plusieurs, dans plusieurs agences.
([ADR-0002](adr/0002-role-est-un-profil-polymorphe.md))
_Dans le code_ : `app/Models/Profiles/` — `OwnerProfile`, `AgentProfile`, `AgencyAdminProfile`,
`ServiceProviderProfile`, `PlatformProfile`.
_À éviter_ : rôle (au sens d'une permission), permission.

**Profil actif** :
Le **Profil** sous lequel une requête agit ; son agence est le périmètre de la requête.
([ADR-0004](adr/0004-profil-actif-resolu-par-middleware.md))
_Dans le code_ : `request()->activeProfile()`, résolu par `ResolveActiveProfile`.

**Capacité** :
Un geste qu'un utilisateur peut faire dans une **Agence**, nommé `<domaine>.<verbe>`. Les capacités s'additionnent
entre les profils ; l'absence de capacité est le refus. ([ADR-0003](adr/0003-capacites-enum-code-defined.md))
_Dans le code_ : l'enum `Capability`, résolu par `MembershipCapabilityResolver`.
_À éviter_ : permission — `spatie/laravel-permission` est banni (ADR-0002).

**Personnel** (d'une agence) :
Les agents et administrateurs **actifs** d'une **Agence**, délégations en vigueur comprises : eux seuls ont le
périmètre de l'agence. ([ADR-0031](adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md))
_Dans le code_ : `MembershipCapabilityResolver::staffAgencyId()`.

**Bailleur** :
La personne qui confie des biens à une **Agence** et en reçoit les loyers ; il n'a accès qu'à ses propres
ressources. ([ADR-0031](adr/0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md))
_Dans le code_ : `OwnerProfile`.

**Locataire** :
La personne qui occupe un bien au titre d'un bail. ([ADR-0005](adr/0005-contrat-http-conserve-roles.md) : `tenant`
est l'un des types de `roles[]`)
_Dans le code_ : `tenant` (`tenant_id` sur un bail).

## Le Radar

**Réponse à lire** :
Une réponse d'annonceur ni confirmée ni révoquée, posée sur un message qui n'a pas encore d'issue, quelle que soit sa
preuve (reçue par l'API WhatsApp ou captures déposées à la main). L'annonceur qui en a une n'est plus **en attente** :
il a répondu. Une lecture, pas une règle d'envoi : seule une réponse reçue par l'API bloque l'envoi.
([ADR-0077](adr/0077-le-radar.md), [ADR-0081](adr/0081-le-radar-prospecte-par-l-api-whatsapp-sur-son-propre-numero.md), TCK-3060)
_Dans le code_ : la file `replied`, `RadarFollowUps::pendingReplies()`.
_À éviter_ : réponse en attente (« en attente » est la file des messages sans réponse).

**Accord confirmé** :
Une réponse d'annonceur qu'un humain a confirmée et que rien n'a révoquée : la seule chose qui rend un accord valide ;
le verdict de l'IA n'en est pas un. **Accord reçu** est la file des annonceurs dont l'accord est confirmé et dont une
annonce n'est encore ni publiée ni laissée à l'opérateur. ([ADR-0077](adr/0077-le-radar.md) §3, TCK-3060)
_Dans le code_ : `RadarConsent::scopeValid()` ; la file `consented`.
_À éviter_ : consentement validé par l'IA, accord vérifié.

**Réclamation** :
Le geste par lequel l'annonceur, par le lien signé de son message d'accord, ouvre son compte et publie lui-même ses
annonces. Le lien expire `radar.claim.link_ttl_days` jours après la **composition** du message qui le porte.
([ADR-0077](adr/0077-le-radar.md) §3)
_Dans le code_ : `RadarClaims`, `ClaimLinks::expiresAt()` ; `consent.claim_expires_at` sur le fil.
_À éviter_ : prise en charge — c'est le verrou de 10 minutes d'un opérateur sur l'annonceur (`claimed_by_id`,
`claim_expires_at` de la table `radar_advertisers`), un autre concept sous le même mot anglais.

**Extraction en attente** :
Une annonce saisie dont la lecture par l'IA n'a pas pu se faire (budget, coupe-circuit, fournisseurs en panne) : elle
attend une reprise, pas un annonceur. ([ADR-0077](adr/0077-le-radar.md))
_Dans le code_ : `captured` avec un `stage_reason` ; `pending_extraction` du tableau de bord.
_À éviter_ : « en attente » seul — c'est la file `awaiting`, des messages envoyés qui attendent une réponse.

**Source disparue** :
L'annonce d'origine qu'un site ne sert plus, alors que le bien qu'elle a fait publier l'est encore.
(TCK-3064)
_Dans le code_ : `source_gone_at`, `RadarListing::scopeSourceGoneOnline()`, `source_gone_online` du tableau de bord.

## Termes retirés

**Courtier** : n'existe plus dans Takussan — ni profil, ni table, ni libellé. Le « password broker » de Laravel est
un homonyme sans rapport. ([ADR-0030](adr/0030-le-courtier-quitte-le-code-et-la-base.md))
