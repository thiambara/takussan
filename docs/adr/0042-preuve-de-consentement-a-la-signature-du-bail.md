# ADR-0042 — Un bail se signe par un code à usage unique sur un PDF figé et haché ; la preuve garde le signataire, l'empreinte, l'heure, l'IP et le canal ; `activate` devient la voie « papier »

- **Statut** : Accepté, **amendé le 2026-10-25** (cf. § *Amendement du 2026-10-25 — un renouvellement ne reporte pas les garants*) et **le 2026-11-10** (cf. § *Amendement du 2026-11-10 — les charges sont un terme du bail*) et **le 2026-11-14**, deux fois (cf. § *Amendement du 2026-11-14 — « le bailleur » qui signe est celui de `BailleurDuBien`* et § *Amendement du 2026-11-14 (bis) — le personnel signe depuis le profil actif*) et **le 2026-11-16** (cf. § *Amendement du 2026-11-16 (TCK-607) — les garants d'un bail signé sont figés*)
- **Amendé aussi le 2026-12-25** : l'empêchement d'activer se juge avant le code, et un SMS refusé franchement ne compte pas (cf. l'amendement daté de ce jour)
- **Amendé aussi le 2026-12-25** : deux routes sans appelant sont retirées (cf. le dernier amendement)
- **Date** : 2026-10-08
- **Tickets** : [TCK-596](../backlog/tickets/done/TCK-596-cycle-locatif-conge-annulation-signature-edl.md) (O17), [TCK-2679](../backlog/tickets/done/TCK-2679-charges-du-bail-terme-du-contrat.md) (charges du bail), [TCK-2803](../backlog/tickets/done/TCK-2803-bloc-locataire-des-baux-hors-de-la-fiche.md) (le bailleur qui signe), [TCK-2810](../backlog/tickets/done/TCK-2810-signature-du-personnel-au-profil-actif.md) (le personnel signe depuis le profil actif)
- **Précise** : [ADR-0031](0031-personnel-de-l-agence-et-cloisonnement-des-bailleurs.md) (qui signe pour
  le bailleur, bailleur suspendu), [ADR-0032](0032-l-api-n-ecrit-plus-de-prose.md) (notifications par
  code).

## Contexte

Mesuré sur la branche de TCK-596 après son §5 :

- `POST leases/{lease}/activate` → `LeaseService::activate` pose `active` et `signed_at = now()`, sur la
  seule autorité de `LeasePolicy::update`. **Aucune preuve de consentement** n'existe : ni de qui, ni de
  quoi, ni quand, ni d'où. Le locataire n'intervient pas.
- `activate` n'accepte que `draft`. Un renouvellement créé `pending_signature` (réglage
  `lease.require_signature`) n'a **aucun chemin** vers `active`.
- `leases.sign` (`Capability`) n'a pour lecteur que la signature d'état des lieux (§5 de TCK-596,
  `LandlordSignatory`).
- `Gate::before` accorde tout au super-admin : une policy seule le laisserait signer pour n'importe
  quelle partie.
- Transport d'un code : `PhoneVerificationService::sendSms` ne fait que journaliser ;
  `DeletionStepUpService` a choisi l'e-mail pour cette raison. Le canal SMS réel existe
  (`SmsChannel` → `SmsRouterDriver`), borné à 5 SMS par heure et par utilisateur, et il refuse tout
  numéro non vérifié (`phone_verified_at`).
- Le PDF du contrat (`pdf.leases.contract`) est **rendu à la volée** à chaque téléchargement, avec la
  date de génération dans son pied de page : deux rendus du même bail n'ont pas la même empreinte.

## Décision

**Un bail se signe sur un document figé : à la demande de signature, son PDF est rendu une fois,
stocké en privé et haché ; chaque partie signe CETTE empreinte par un code à usage unique ; la seconde
signature active le bail. `activate` ne reste que pour la signature hors plateforme, contrat numérisé
à l'appui.**

1. **L'objet signé.** `POST leases/{lease}/signature-request` (gestionnaire du bail) rend le PDF du
   contrat, le range dans la collection média privée `signed_contract` (un seul fichier), et pose
   `leases.contract_sha256` (SHA-256 des octets stockés) et `signature_requested_at`. Le bail passe
   `pending_signature`. Une signature lie **cette** empreinte (`document_sha256`) ; seules comptent
   celles dont l'empreinte est l'empreinte courante. Toute modification du bail en attente (colonne
   du contrat, garant attaché ou détaché) **défige** le contrat (`contract_sha256 = null`) : les
   signatures déjà posées cessent de compter, une nouvelle demande refige un nouveau PDF.
   **Le contrat imprime tout ce que le bail exécute** (amendé après VERIF-596, M2) : chaque colonne
   de `Lease::CONTRACT_PRINTED_TERMS` — dont la pénalité de retard (taux, délai de grâce), les
   conditions particulières, le préavis et l'indemnité de résiliation anticipée applicables — a sa
   ligne dans `pdf.leases.contract`, et un test rend la vraie vue terme par terme. Une fois le bail
   signé, ces termes ne se modifient plus par `PATCH` (422 `lease.terms_locked`) : la pénalité
   exécutée reste celle que les parties ont lue. Avant la signature, la modification défige.
   **Un terme lu dans un réglage global est figé sur le bail avec le contrat** (amendé après
   VERIF-596 passe 2, N1) : l'indemnité de départ anticipé (`lease.early_termination_penalty_months`)
   et le plafond de révision du loyer (`lease.rent_review_max_pct`) étaient imprimés (ou absents)
   au contrat, puis relus dans le réglage **au jour** de l'exécution — un réglage changé changeait
   l'indemnité de tous les baux signés. Les colonnes `leases.early_termination_penalty_months` et
   `leases.rent_review_max_pct` sont posées par la demande de signature et par la voie papier (la
   valeur négociée sur le bail, sinon le réglage du moment), imprimées, et lues par
   `EarlyTerminationService::computePenalty` et `RentReviewService` ; nulles (bail antérieur), le
   réglage s'applique. Elles suivent la règle des termes imprimés (`lease.terms_locked`).
   **Un renouvellement les hérite du parent** (amendé après VERIF-596 passe 3, N1') :
   `LeaseRenewalService::renew` les recopie comme les autres termes imprimés, sauf valeur renégociée
   dans le corps du renouvellement (`RenewLeaseRequest`, mêmes bornes que le `PATCH`). Un enfant né
   `active` sans signature exécute donc les termes signés sur le parent — et non le réglage du jour,
   ce qui n'est **pas** la sémantique d'un bail antérieur : le parent a une valeur figée et signée.
   Un enfant `pending_signature` hérite de la valeur, que sa demande de signature fige et imprime.
   Seul un parent antérieur (colonnes nulles) donne un enfant nul.
   **Un renouvellement qui change un terme signé est un avenant, et se signe** (amendé après VERIF-596
   passe 4, m-d, décision de session réversible, signalée au porteur) : si le parent est figé
   (`contract_sha256` posé, ou termes d'exécution figés) et que le renouvellement change un terme
   imprimé renégociable (loyer, caution, pénalités de retard, indemnité, plafond, clauses,
   conditions — `LeaseRenewalService::RENEGOTIABLE_SIGNED_TERMS`), l'enfant naît `pending_signature`
   quel que soit `lease.require_signature`, et ne s'exécute qu'une fois signé, par code ou sur papier.
   Sans cela, un renouvellement à J+1 à +50 % s'exécutait le lendemain sans le locataire, au-dessus du
   plafond que `force` ne passe plus. Un renouvellement sans changement de terme, ou d'un parent
   antérieur, suit le réglage comme avant.
   **Le parent ne cède sa place qu'à un enfant en vigueur, et chaque mois ne se facture qu'une fois**
   (amendé après VERIF-596 passe 5, M-E) : la relève du parent — fin ramenée à la veille du début de
   l'enfant, échéances de loyer non réglées dues à partir de ce début passées `cancelled` (tracées
   par `lease_renewal_schedule_cancelled`), statut `renewed` — se fait à la naissance d'un enfant
   `active`, et à l'**activation** d'un enfant `pending_signature` (`LeaseService::completeActivation`,
   par code ou sur papier, sous verrou). D'ici là, le parent reste `active`, fin et échéancier
   intacts : un locataire qui ne signe pas l'avenant garde son bail. Une échéance du chevauchement
   déjà engagée (réglée, en partie, pénalité payée, ou paiement en ligne ouvert) n'est jamais
   annulée en silence : 409 `lease.renewal_overlaps_paid_schedule` avec les échéances en cause, au
   renouvellement comme à l'activation. Un paiement en ligne confirmé sur une échéance annulée est
   marqué double encaissement, à rembourser ; on n'en ouvre plus sur elle. Un parent parti entre-temps
   (préavis, résiliation) refuse l'activation de l'enfant : 409 `lease.renewal_parent_not_renewable`,
   la règle même de `renew` (amendé après VERIF-596 passe 6, M-F) ; le recours est de résilier ce
   renouvellement, le préavis et la résiliation du parent restant ouverts.
   **Toutes les voies de résiliation lisent le terme figé** (amendé après VERIF-596 passe 4, M-T) : la
   résiliation anticipée formelle (`EarlyTerminationService`) comme la résiliation immédiate
   (`POST leases/{id}/terminate`, `LeaseService::terminate`) facturent
   `EarlyTerminationService::computePenalty` — le terme figé, borné aux mois restants ; le réglage
   seulement pour un bail antérieur. Un bail figé à 0 ne produit aucune ligne de pénalité. La
   résiliation immédiate facturait auparavant `min(mois restants, 3)` loyers en dur, quel que soit le
   contrat signé. Elle juge statut et indemnité sur la ligne verrouillée.
   **Le PDF figé est celui de la ligne verrouillée** (amendé après VERIF-596 passe 4, M-R) : le rendu
   reste hors verrou (en production, un aller-retour réseau), puis, sous le verrou et avant de figer,
   la ligne est comparée au rendu — termes imprimés (dont les deux termes d'exécution), parties,
   garants. Un écart rend 409 `lease_signature.terms_changed` ; rien n'est figé, aucun média n'est
   créé, et le client relance.
   `late_fees.cap_percent` n'est **pas** figé, délibérément : ce plafond ne peut que **baisser** la
   pénalité de retard imprimée, il ne joue jamais contre le locataire. **La dérogation
   `leases.rent_review_force` ne dépasse pas un plafond figé** (tranché après VERIF-596 passe 3, m-b,
   décision de session, réversible) : le contrat signé imprime « Variation de N % au plus » sans
   réserve, et la plateforme n'exécute pas une exception qu'aucune partie n'a lue. Au-dessus d'un
   plafond figé, la révision rend 422 `lease.rent_review_above_contract_cap`, même avec `force` et la
   capacité ; le dépassement d'un plafond contractuel passe par un renouvellement (qui peut le
   renégocier) ou un avenant signé. `force` ne vaut plus que pour un bail antérieur, dont la colonne
   est nulle et le plafond, le réglage global. L'autre voie — imprimer la réserve au contrat — a été
   écartée : elle aurait fait signer au locataire une clause que la plateforme seule déclenche.
   **Le contrat figé est une preuve** (amendé après la vérification adverse VERIF-596, B1) : aucune
   route générique ne le supprime — `DELETE /api/media/{id}` refuse la collection `signed_contract`
   (et les `room_photos` d'un état des lieux sorti du brouillon) **avant** la policy, super-admin
   compris (`media.evidence_locked`, 403). Et tout lecteur **ferme à l'échec** : un contrat figé
   introuvable, ou dont les octets n'ont plus l'empreinte enregistrée, n'est jamais remplacé par un
   rendu à la volée — téléchargement 409 et signature 409 (`lease_signature.contract_missing`).
2. **Le canal du code.** SMS si le signataire a un numéro **vérifié**, sinon e-mail (`users.email` est
   toujours renseigné). Code à 6 chiffres, valable 10 min, lié au bail, au signataire, au rôle et à
   l'empreinte ; renvoi espacé de 60 s ; **5 essais faux verrouillent** la signature de ce signataire
   sur ce bail pendant 15 min (aucun nouveau code pendant le verrou) — le compteur vit la durée du
   verrou et **un renvoi ne le remet pas à zéro** (amendé après VERIF-596, m1) ; le faux qui pose le
   verrou rend déjà 423 ; un code juste est **consommé**
   (un rejeu est refusé). La route d'envoi porte un limiteur par utilisateur (3/min, 10/h), en plus
   de la borne du canal SMS. Patron `DeletionStepUpService`, avec le compteur d'essais en plus.
3. **Ce qui est conservé** (`lease_signatures`) : bail, rôle (`tenant` | `landlord`), méthode (`otp` |
   `paper`), signataire, `on_behalf_of_user_id`, `document_sha256`, `signed_at`, adresse IP, agent
   utilisateur, canal du code et destination **masquée** ; pour `paper`, l'auteur de l'enregistrement.
   Unicité `(lease_id, role, document_sha256)`. L'IP et l'agent utilisateur ne sortent **jamais** de
   l'API : ce sont des pièces de preuve, pas des données d'écran.
4. **Pour le compte du bailleur** (option par défaut du ticket). Le bailleur signe lui-même s'il a un
   compte, sauf s'il est suspendu dans l'agence du bail (ADR-0031 §2). Sinon un membre du personnel
   de l'agence du bail titulaire de `leases.sign` **dans cette agence** signe pour son compte, au titre
   du mandat de gestion : `LandlordSignatory`, le prédicat déjà partagé avec l'état des lieux. Le
   service **revérifie** le signataire (locataire du bail, ou `LandlordSignatory::allows`) et répond
   403 sinon, super-admin compris. La mention « pour le compte de » est portée par la **preuve** et
   par l'écran ; elle n'est **pas** écrite dans le PDF signé, parce que l'écrire changerait l'empreinte
   que les deux parties ont signée.
5. **Le locataire sans compte** (option par défaut du ticket). La v1 exige un compte : la demande de
   signature est refusée (422) si le locataire du bail n'a pas de compte. La voie est alors la
   signature hors plateforme (§6).
6. **Le sort d'`activate`.** Elle devient la voie **papier** : contrat numérisé **obligatoire** (PDF ou
   image, 10 Mo), rangé dans `signed_contract`, haché, et une preuve `method = paper` par partie, avec
   l'auteur de l'enregistrement. Elle accepte `draft` **et** `pending_signature`. Elle émet toujours
   l'échéancier et `LeaseActivated`. Parce qu'elle enregistre une preuve **pour le bailleur**, elle
   exige le gestionnaire du bail **et** `LandlordSignatory::allows` — la règle de la voie par code
   (amendé après VERIF-596, M1 : un agent sans `leases.sign` activait le bail avec n'importe quelle
   image). Le super-admin n'a **pas** de voie papier. L'écran lit `can_activate_on_paper`.
7. **La sortie de l'impasse `pending_signature`.** Un renouvellement `pending_signature` atteint
   `active` par la demande de signature puis les deux codes, ou par la voie papier.
8. **L'activation à la seconde signature** se fait dans la transaction de cette signature, sous le
   verrou de la ligne du bail, une seule fois (relecture du statut sous verrou) : `active`,
   `signed_at`, échéancier après validation de la transaction, `LeaseActivated`.
9. **Notifications par code** : « bail à signer » à chaque partie à la demande ; « bail signé par X »
   à l'autre partie ; « bail signé » à toutes à l'activation.

## Conséquences

- `POST leases/{lease}/activate` sans fichier est refusé (422) : l'écran « Activer » du bail devient
  « Activer sur contrat papier » et demande le scan. Les appels de service (`LeaseService::activate`)
  restent possibles pour le code interne.
- Le PDF servi par `GET leases/{lease}/contract/pdf` est le PDF figé dès qu'il existe ; avant, il reste
  rendu à la volée (brouillon).
- Un bail modifié pendant l'attente doit être redemandé, et les deux parties re-signent : c'est voulu,
  ce qu'elles ont lu n'est plus ce qui serait exécuté.
- Un SMS refusé par la borne du canal (5/h) ne part pas, sans erreur pour l'appelant : le code reste
  valable, le renvoi suivant peut partir par le même canal une fois la fenêtre passée.
- Le locataire sans compte ne signe pas en ligne en v1.

## Application

- Migrations du 2026-10-08 : `create_lease_signatures_table`, `add_contract_signature_columns_to_leases`.
- `app/Models/LeaseSignature.php`, collection `signed_contract` de `Lease`.
- `app/Services/Lease/LeaseSignatureService.php`, `app/Services/Lease/LeaseSignatureOtpService.php`,
  `app/Services/Lease/LandlordSignatory.php`.
- `LeaseSignatureController`, `LeasePolicy::sign` / `requestSignature`, `LeaseController::activate`,
  `DocumentPdfController::leaseContract`.
- Tests : `LeaseSignatureTest` (parcours, verrou, rejeu, bail modifié, tiers, super-admin, agent avec et
  sans `leases.sign`, preuve, renouvellement) et `LeaseTest` (voie papier).

## Amendement du 2026-10-25 — un renouvellement ne reporte pas les garants

- **Ticket** : [TCK-2316](../backlog/tickets/done/TCK-2316-bail-renouvele-sans-garant-et-avoir-a-lignes.md)
  (P231.01, décision du porteur du 2026-10-25).

**Constat.** Le § 1 fait hériter à l'enfant d'un renouvellement les termes imprimés et signés du
parent, et ne disait rien des garants. `LeaseRenewalService::renew` recopiait l'ancienne colonne
`guarantor_id`, mais pas le pivot `lease_guarantor` dont le contrat imprime la section des garants :
un enfant né `active` figeait donc un contrat sans garant, sans que personne l'ait décidé ni que
rien le dise (mesuré : parent à un garant, enfant à zéro, `contract_sha256` posé).

**Décision.** Le bail renouvelé **naît sans garant**, et la réponse et l'écran le disent. Une
caution signée pour un bail n'engage pas d'office le bail suivant : le cautionnement ne se présume
pas, et le garant ne signe pas dans l'outil. Ni le pivot ni `guarantor_id` ne passent à l'enfant ;
`POST leases/{lease}/renew` rend `meta.guarantors_not_carried_over` (le nombre de garants du
parent), et le récapitulatif du renouvellement l'annonce avant la confirmation. Rattacher ensuite
un garant à l'enfant suit la règle du § 1 : cela défige son contrat.

**Ce qui n'est pas gardé.** Recopier les garants reste au porteur, si un avis juridique dit que le
cautionnement suit le bail renouvelé (OHADA). Que le rattachement d'un garant à un enfant déjà né
`active` défige bien son contrat n'a pas été re-mesuré par ce ticket.

## Amendement du 2026-11-10 — les charges sont un terme du bail

- **Ticket** : [TCK-2679](../backlog/tickets/done/TCK-2679-charges-du-bail-terme-du-contrat.md).
- **Décision du porteur** (2026-11-10, point n° 7, option b) : les charges du bail entrent dans le lot de l'audit UX de la partie connectée ([ADR-0100](0100-une-page-paiements-par-public.md) § 6).

**Constat** (relevé sur `dev`, 1bce3798a). Le bien porte `monthly_charges` (§ 1.1) ; le bail n'a **aucune** colonne de charges. Le type d'échéance `charges` existe (`LeasePaymentType::Charges`), avec son reçu (`DocumentPdfController`) et sa place dans l'encaissé et les reversements (`CollectedPayments`, `PayoutCalculator`), mais seule la saisie manuelle en crée (`POST leases/{lease}/payments`) : l'échéancier (`LeaseService::generateSchedule`) n'écrit que le loyer et la caution. Le contrat (`pdf.leases.contract`) n'imprime aucune charge.

**Décision.**

1. **`leases.monthly_charges`** (décimal, facultatif) est un **terme imprimé** : il entre dans `Lease::CONTRACT_PRINTED_TERMS`, et le contrat l'imprime par une ligne « Charges mensuelles » sous le loyer — **seulement quand il est posé et non nul**. Le § 1 s'applique tel quel : modifié avant la signature, il défige ; après, il se refuse (`lease.terms_locked`).
2. **Un bail en attente de signature sans charges ne défige pas** : la ligne n'est pas imprimée quand la colonne est nulle, donc le rendu et l'empreinte d'un contrat déjà figé restent les mêmes. Aucun bail signé ne change.
3. **L'échéancier appelle les charges à part** : pour chaque échéance de loyer, une échéance `charges` de même période, de même date et de montant `monthly_charges × mois de la période`. Elle suit le loyer dans la sortie anticipée et dans le renouvellement (mêmes règles d'annulation et de recouvrement). Elle n'est **jamais** soumise à la pénalité de retard (`LateFeeCalculator` reste réservé au loyer) ni à la révision du loyer.
4. **Le préremplissage** : à la création du bail, `monthly_charges` vient du bien (`properties.monthly_charges`), modifiable ; l'agent le voit dans le total à l'entrée.
5. **Le renouvellement** reporte les charges du parent comme les autres termes imprimés.

**Ce qui n'est pas décidé.** La régularisation annuelle des charges (le type `regularization` existe, saisi à la main) reste manuelle.

## Amendement du 2026-11-14 — « le bailleur » qui signe est celui de `BailleurDuBien`

- **Ticket** : [TCK-2803](../backlog/tickets/done/TCK-2803-bloc-locataire-des-baux-hors-de-la-fiche.md).
- **Précise** : le § 4 (« le bailleur signe lui-même »).

**Constat** (mesuré le 2026-11-14). `LandlordSignatory::isLandlord` comparait `leases.landlord_id` à
l'utilisateur. Or `landlord_id` recopie l'agent qui a saisi le bien pour l'agence (TCK-1926). L'agent
créateur PARTI de l'agence, à qui `GET leases/{lease}` rend 403, obtenait donc le code
(`signature/otp` 202) et signait le bail au nom du bailleur (`signature` 200, réponse portant le
locataire entier). Il signait aussi l'état des lieux pour le bailleur, dont c'était la seule garde.

**Décision.**

1. **« Le bailleur » du § 4 s'entend au sens de `BailleurDuBien::est`** (TCK-1718, TCK-1926) : le
   désigné du bail, ET bail sans agence ou profil propriétaire dans l'agence du bail. C'est la règle de
   `LeasePolicy::view`. Elle vaut pour toutes les portes qui partagent `LandlordSignatory` : le code et
   la signature, la voie papier, la signature d'état des lieux, `can_sign_as` et
   `can_activate_on_paper`.
2. **L'agent créateur, parti ou non, n'est pas bailleur du seul fait de `landlord_id`.** En poste, il
   signe par la voie du personnel mandaté (`leases.sign` dans l'agence du bail, le rôle système
   `agent` la tient) : l'état final d'une signature est le même qu'avant (mesuré par instantané :
   preuves, voie papier, état des lieux, journal, notifications). Parti, il ne signe plus. Un agent en
   poste dont le rôle personnalisé n'a pas `leases.sign` perd la signature.
3. **`onBehalfOf` garde sa comparaison brute** : l'agent créateur en poste qui signe par mandat reste
   enregistré « pour lui-même », comme avant. Aucune preuve déjà écrite ne change.

**Ce qui n'était pas décidé**, et l'est depuis. Le personnel de deux agences, sans profil actif dans
celle du bail, signait encore pour le bailleur (`isStaffAt`) alors que `view` le refusait (profil
actif, ADR-0031 §3). Ce n'était pas un accès hors droit. Il était nommé comme exception dans le test de
TCK-2803 ; l'alignement est décidé par l'amendement suivant (TCK-2810).

## Amendement du 2026-11-14 (bis) — le personnel signe depuis le profil actif

- **Ticket** : [TCK-2810](../backlog/tickets/done/TCK-2810-signature-du-personnel-au-profil-actif.md).
- **Décision du porteur du lot** (2026-11-14) : l'exception nommée par TCK-2803 se ramène à zéro.
- **Précise** : le § 4 (« le personnel de l'agence signe pour le compte du bailleur ») et la décision 1
  de l'amendement précédent.

**Constat** (relu sur `765093279`, 2026-11-14). La lecture du bail juge le personnel sur le **profil
actif** : `LeasePolicy::view` → `BasePolicy::isStaffOf` → `User::staffAgencyId()` (ADR-0031 §1 et §3).
La voie 2 de `LandlordSignatory` le jugeait sur **toute** agence où il est personnel
(`MembershipCapabilityResolver::isStaffAt($user, $lease->agency_id)`). Le personnel de A et de B, profil
actif B, recevait donc le code (`signature/otp` 202) et signait pour le bailleur un bail de A qu'il ne
lisait pas (`GET leases/{lease}` 403). La signature d'état des lieux, dont `LandlordSignatory` est la
seule garde, l'admettait de même. La voie papier était déjà alignée : `ActivateLeaseRequest` exige aussi
`LeasePolicy::update`, qui juge le personnel par `isStaffOf`.

**Décision.**

1. **Le personnel mandaté se juge comme dans `view`** : personnel de l'agence du bail **au sens du
   profil actif** (`$user->staffAgencyId() === $lease->agency_id`), et `leases.sign` dans cette agence
   (`canActAt`, inchangé). La délégation de rôle en vigueur compte toujours : `staffAgencyId` la lit par
   `isStaffAt`, restreint à l'agence du profil actif.
2. **La règle est plus large que « personnel de deux agences »** : perd aussi la signature le personnel
   de A dont le profil actif est un profil de bailleur dans B, et le compte de plusieurs agences sans
   profil résolu (aucune auto-bascule, donc aucun périmètre). Dans chacun de ces cas, `view` le refuse
   déjà ; il signe en basculant sur son profil de A, d'où il lit le bail.
3. **Elle vaut pour toutes les portes qui partagent `LandlordSignatory`** : le code et la signature du
   bail (`LeasePolicy::sign`, `LeaseSignatureService::assertSigner`), `rolesFor` et `can_sign_as`, la
   signature d'état des lieux (`InventorySignatureService::canSignAs`), et la voie papier (déjà fermée
   par `update`, inchangée).
4. **La voie du bailleur ne change pas** (`BailleurDuBien::est`, amendement précédent) : un bailleur
   signe pour lui-même quel que soit son profil actif. `onBehalfOf` et tout ce qui s'enregistre
   (preuves, `on_behalf_of`, `owner_signed_by`, `owner_signed_on_behalf_of`) ne changent pas pour le
   personnel dont le profil actif est l'agence du bail.

**Hors de la décision.** Les autres usages d'`isStaffAt` jugent un TIERS (la cible d'une affectation)
et restent voulus. Aucune bascule automatique de profil depuis l'écran de signature.

**Application.** `app/Services/Lease/LandlordSignatory.php::isMandatedStaff()` ; la confrontation de
toutes les portes à `view` (`BailLocataireDeLaListeEtDesGestesTest::test_ac1_chaque_porte_de_geste_est_incluse_dans_view`,
qui attend désormais `[]`, état des lieux compris) et `tests/Feature/Lease/SignatureAuProfilActifTest.php`.

## Amendement du 2026-11-16 (TCK-607) — les garants d'un bail signé sont figés

- **Ticket** : [TCK-607](../backlog/tickets/done/TCK-607-bail-renouvele-ou-resilie-ne-paie-ni-ne-rend-deux-fois.md)
  (n3, verif-596 passe 2, `test_l4`). **Décision du porteur du 2026-11-16, option (b).**

**Constat.** Le § 1 imprime les garants au contrat, mais `POST leases/{lease}/guarantors` et
`DELETE leases/{lease}/guarantors/{g}` ne lisaient pas le statut : sur un bail **actif**, rattacher un
garant rendait 201. `unfreezeContract()` n'agit que sur un bail `pending_signature` : sur un bail
actif, la liste des garants divergeait du contrat signé sans que rien ne le dise. L'amendement du
2026-10-25 affirmait que rattacher un garant à l'enfant d'un renouvellement « défige son contrat » :
c'est faux pour un enfant né `active` : `unfreezeContract()` ne le touche pas, son `contract_sha256`
reste inchangé après le rattachement (épinglé, sur un enfant construit par fabrique, par
`LeaseGuarantorFreezeTest::test_le_garant_de_l_enfant_ne_touche_pas_l_empreinte_de_son_contrat`).

**Décision.**

1. **Rattacher ou retirer un garant se fait sur un bail `draft` ou `pending_signature`**, où le contrat
   n'est pas figé ou se défige (§ 1, inchangé).
2. **Sur un bail `active`, une seule exception : l'enfant d'un renouvellement
   (`renewed_from_lease_id` posé) qui n'a encore AUCUN garant en reçoit un.** Il naît sans garant
   (amendement du 2026-10-25) ; le garant se rattache après coup, une fois. Le geste est **à usage
   unique** : dès qu'il a un garant, l'enfant est figé comme les autres — ni second garant, ni retrait.
3. **Partout ailleurs** — retrait sur un bail actif, tout geste sur un bail `terminating`,
   `terminated`, `expired` ou `renewed` — **409 `lease.guarantors_frozen`**, sans rien écrire (ni
   pivot, ni fiche de garant neuve).
4. Le statut, l'exception et le compte des garants se jugent sur la ligne `leases` **verrouillée** et
   le pivot relu sous ce verrou, dans la transaction du geste : un bail activé entre la liaison de
   route et le verrou est jugé `active`.

**Ce que la décision ne fait pas.** Le contrat figé de l'enfant n'est ni défigé ni re-figé (l'avenant
tracé était l'option (c), non retenue) : l'empreinte du contrat figé de l'enfant ne change pas, et ce
contrat a été rendu avant le rattachement — il ne peut donc pas imprimer ce garant (non re-mesuré sur
le PDF lui-même).

**Application.** La règle unique est `Lease::acceptsGuarantorChange()` : l'API la juge sous le verrou
(`LeaseController::abortUnlessGuarantorsEditable()`, appelée par `attachGuarantor` et
`detachGuarantor`), et `LeaseResource` la sert à la fiche (`abilities.attach_guarantor`, avec la règle
d'`update`), qui n'offre « Ajouter un garant » que là où l'API l'accepte ; `lang/{fr,en,wo}/errors.php` (`lease.guarantors_frozen`, wo = fr) ;
`tests/Feature/Lease/LeaseGuarantorFreezeTest.php` et `LeaseContractTermsTest` (course avec une
activation : 409 jugé sous verrou).

## Amendement du 2026-12-25 — l'empêchement d'activer se juge avant le code

*Décisions du porteur du 2026-12-25 (« je valide tout »), pistes P308.02 et P308.05.*

1. **Ce qui empêcherait l'activation se juge avant d'essayer le code**, sous le verrou, puis de nouveau à l'activation. Quand l'autre
   partie a déjà signé, il se juge aussi avant l'envoi : refus codé, aucun SMS.
2. **Un SMS que tous les fournisseurs refusent franchement ne compte pas** dans la borne du canal (5 par heure). Un échec ambigu
   compte toujours.
3. **La borne atteinte se dit** : un refus codé porte son délai réel, et l'écran l'affiche. L'envoi sans erreur pour l'appelant,
   décrit plus haut, ne vaut plus pour les codes de signature.

## Amendement du 2026-12-25 — deux routes sans appelant sont retirées

*Décisions du porteur du 2026-12-25 (« Je valide les pistes »), pistes P310.06 et P310.07.*

1. **`POST leases/{id}/terminate` et `LeaseService::terminate` sont retirés.** La résiliation anticipée formelle
   (`EarlyTerminationService`) est la seule voie, avec son préavis et ses avis.
2. **`DELETE /api/media/{id}` est retirée.** Un contrat signé ne se supprime donc par aucune route, et chaque pièce ne se retire que
   par sa route propre.
