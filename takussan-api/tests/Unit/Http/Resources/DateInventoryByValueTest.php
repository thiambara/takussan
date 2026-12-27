<?php

namespace Tests\Unit\Http\Resources;

use App\Models\User;
use DateTimeInterface;
use Illuminate\Contracts\Support\Arrayable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Routing\Route;
use Illuminate\Support\Collection;
use JsonSerializable;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\ResourceInventory;
use Tests\Support\ResourceSubjects;
use Tests\Support\WireDateForm;
use Tests\TestCase;

/**
 * TCK-327 / AC2 — **l'inventaire des dates émises, par VALEUR et non par NOM.**
 *
 * `DateRepresentationTest`, à côté, fige la correspondance cast ↔ forme **champ par champ** : ses
 * deux `#[DataProvider]` sont écrits à la main, délibérément, parce qu'ils énumèrent les champs
 * dont la forme est un contrat. Ce fichier-ci répond à l'autre moitié de la question, celle qu'un
 * provider manuel ne peut pas atteindre : *y a-t-il une date que personne n'a pensé à lister ?*
 *
 * **Pourquoi ni ce test ni la garde statique ne suffisent seuls.**
 * `scripts/check-resource-date-format.mjs` lit le SOURCE et reconnaît une date à son NOM de clé
 * (`*_at`, `*_date`, `*_since`…). Il voit donc les branches jamais exécutées — un `whenLoaded`
 * dont la relation n'est pas chargée ici — et il rate tout ce qu'on n'a pas pensé à nommer :
 * `member_since` lui a échappé jusqu'à ce qu'on ajoute `_since` à sa liste de suffixes.
 * Ce test-ci EXÉCUTE la ressource et lit la VALEUR : il ne peut pas rater une date à cause de son
 * nom, et il ne voit que ce qui a été exécuté. *Les deux gardes se trompent différemment, et
 * c'est la seule raison d'en avoir deux.*
 *
 * Le cas qui le prouve est dans l'arbre : `Accounting/MatchCandidateResource::paid_at` émet
 * `2026-08-17` pour un champ dont le cast amont est `datetime`. **Par valeur, c'est conforme** —
 * une date calendaire est l'une des deux formes d'ADR-0018 — et ce test le laisse passer à juste
 * titre. Seule la garde statique, qui connaît le cast, peut le compter ; elle le fait, en
 * exception écrite.
 */
class DateInventoryByValueTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Les clés qu'AUCUNE des 96 résolutions n'atteint, et pourquoi elles ne compromettent pas AC2.
     *
     * Ce n'est pas une liste d'exemptions de format : c'est l'inventaire ÉCRIT de ce que le
     * parcours ne regarde pas. Il est gardé à l'égalité stricte — une clé de plus fait rougir,
     * une clé de moins aussi.
     *
     * @var array<string,string>
     */
    private const CLES_JAMAIS_ATTEINTES = [
        'App\Http\Resources\AgencyUpgradeRequestResource::shared_identifiers' => '`when(super-admin)` — des listes '
            .'`{id, name}` d\'agences (TCK-601), jamais une date. Le parcours ne lit pas en super-admin.',
        // TCK-3054
        'App\Http\Resources\AnnouncementResource::dismissals_count' => '`whenCounted()` sur `include=dismissalsCount` '
            .'(« fermée par N personnes ») : un ENTIER, jamais une date. Le sujet du parcours ne charge pas le compte.',
        'App\Http\Resources\Api\Admin\PlanResource::0' => '`mergeWhen()` des agrégats d\'impact (TCK-3045), posés par '
            .'`PlanController` seul : des comptes et une chaîne décimale, jamais une date. Le sujet nu n\'a pas d\'agrégats.',
        'App\Http\Resources\Api\Admin\PlatformPayoutResource::breakdown' => '`when()` sur un `additional()` que seul '
            .'`PlatformPayoutController::presenter()` pose (TCK-1205) : `PlatformPayoutService::breakdown()`, '
            .'`{booking, lease}` × `{count, gross, fees}` — un ENTIER et deux montants, jamais une date.',
        'App\Http\Resources\Api\Admin\PlatformPayoutResource::no_approver_left' => '`when()` sur un `additional()` que seul '
            .'`PlatformPayoutController::presenter()` pose (TCK-3455) : un BOOLÉEN, jamais une date.',
        // TCK-3043
        'App\Http\Resources\Api\Admin\PlatformPayoutResource::payments' => '`when()` sur un `additional()` que seul '
            .'`PlatformPayoutController::presenter()` pose : `PlatformPayoutService::payments()`, dont la seule date, '
            .'`paid_at`, sort par `BaseResource::instantOnWire()` (ADR-0018) ; le reste, des chaînes et des montants.',
        'App\Http\Resources\Api\Admin\PlatformPayoutResource::payments_count' => '`when()` sur un `additional()` que seul '
            .'`PlatformPayoutController::presenter()` pose : un ENTIER, jamais une date.',
        // TCK-3063
        'App\Http\Resources\Api\Admin\RadarAdvertiserResource::claim_reminders' => '`when()` sur les sous-requêtes '
            .'`claim_reminders_sent`/`claim_reminders_last_at` que seul `RadarAdvertiserController::index` pose dans « Accord reçu » '
            .'(et l\'historique de `asCard()`, que le parcours ne résout pas) : `{sent, max, last_sent_at, next_possible_at}`, dont '
            .'les dates sortent par `BaseResource::instantOnWire()` (ADR-0018) ; épinglées par `RadarClaimReminderTest`.',
        'App\Http\Resources\Api\Admin\RadarAdvertiserResource::counts' => '`when()` sur des `withCount` aliasés (`reviewed_count`, '
            .'`contacted_count`, `consented_count`) que seul `RadarAdvertiserController::index` pose (TCK-2388) : trois '
            .'ENTIERS, jamais une date. Le sujet du parcours vient d\'une factory, pas de cette requête.',
        // TCK-3066
        'App\Http\Resources\Api\Admin\RadarListingResource::closed' => '`when()` sur la clôture que seul '
            .'`RadarListingResource::withClosure()` pose (fiche seule : `show`, gestes, `source`) : `{event, by: {id, name}, at}`, '
            .'dont la seule date, `at`, sort par `BaseResource::iso()` (ADR-0018) ; épinglée par `RadarListingClosedByTest`.',
        // TCK-3064
        'App\Http\Resources\Api\Admin\RadarListingResource::property' => '`whenLoaded()` sur la relation posée par '
            .'`RadarListingResource::preparePage()` sous `filter[source_gone]=1` seulement : `{id, title, reference_number, slug, '
            .'is_public}` du bien représenté, jamais une date. Le sujet du parcours ne passe pas par la page.',
        // TCK-3064
        'App\Http\Resources\Api\Admin\RadarTargetResource::funnel' => '`when()` sur l\'attribut posé par '
            .'`RadarTargetFunnel::attach()` sous `include=funnel` seulement : quatre ENTIERS (`found`, `reviewed`, `contacted`, '
            .'`published`), jamais une date. Le sujet du parcours vient d\'une factory.',
        // TCK-2958 — sur demande (`avecGestes`) : la page du show et la relecture d'une carte du fil.
        // TCK-3081 — `when()` sur l'attribut que `UserDetailController::show` ne pose que pour le `super_admin` : un
        // booléen et un code de refus (`target_self`…), jamais une date.
        'App\Http\Resources\Api\Admin\UserDetailResource::can_impersonate' => '`when(super_admin)` — un booléen, '
            .'jamais une date (TCK-3081).',
        'App\Http\Resources\Api\Admin\UserDetailResource::impersonation_refusal' => '`when(super_admin)` — un code '
            .'de refus ou null, jamais une date (TCK-3081).',
        'App\Http\Resources\BookingResource::abilities' => '`when()` sur un lecteur passé par `avecGestes()` (TCK-2958) : '
            .'`confirm`, `reject`, `cancel`, trois booléens, jamais une date.',
        'App\Http\Resources\BookingResource::agency_suspension' => '`when()` sur le même lecteur que `abilities` (TCK-3617) : `null` '
            .'ou deux textes, le contact de l\'assistance, jamais une date.',
        // TCK-2879
        'App\Http\Resources\BookingResource::amount_paid' => '`when()` sur une somme que seul le `withSum` de '
            .'`BookingController::index` pose (TCK-2879) : un MONTANT (float), jamais une date.',
        // TCK-3619
        'App\Http\Resources\BookingResource::customer_reach' => '`when()` sur un lecteur passé par `avecGestes()` (TCK-3619) : '
            .'`account`, `sms` ou `none`, un code, jamais une date.',
        // TCK-2893 — posés par `BookingGuarantorFacts::prime()` pour le seul personnel de l'agence du bien.
        'App\Http\Resources\BookingResource::declared_monthly_income_masked' => '`when()` sur un masque que seul '
            .'`BookingGuarantorFacts::prime()` pose (TCK-2893) : `Masking::presence()`, `••••` ou `null` — jamais une date.',
        // TCK-2872
        'App\Http\Resources\BookingResource::dossier' => '`when()` sur une complétude que seul '
            .'`BookingDossierService::prime()` pose (index et présentation de `BookingController`, TCK-2872) : deux ENTIERS '
            .'et une liste de codes de pièce (`DossierPiece`), ou `null` pour un séjour — jamais une date.',
        // TCK-2893
        'App\Http\Resources\BookingResource::guarantors' => '`when()` sur une liste que seul `BookingGuarantorFacts::prime()` '
            .'pose (TCK-2893) : `id` (ENTIER), prénom, nom et lien (chaînes de `guarantors`) — jamais une date.',
        'App\Http\Resources\BookingResource::has_guarantor' => '`when()` sur un BOOLÉEN que seul '
            .'`BookingGuarantorFacts::prime()` pose (TCK-2893) — jamais une date.',
        'App\Http\Resources\BookingResource::income_to_rent_ratio' => '`when()` sur un rapport que seul '
            .'`BookingGuarantorFacts::prime()` pose (TCK-2893) : un NOMBRE au dixième (`BookingConditions::incomeToRentRatio`) ou `null` — jamais une date.',
        // TCK-2870 — posés par `BookingCustomerFacts::prime()` pour le seul personnel, comme `visits_on_property`.
        'App\Http\Resources\BookingResource::last_visit_on_property' => '`when()` sur la dernière visite que seul '
            .'`BookingCustomerFacts::prime()` pose (TCK-2870) : sa date passe par `$this->iso()` (instant, forme d\'ADR-0018), '
            .'le verdict est une valeur d\'enum (`report_outcome`) ; la forme exacte est vérifiée par '
            .'`BookingCustomerFieldsTest::test_ac4_the_staff_reads_the_date_and_the_verdict_of_the_last_visit`. Le sujet vient d\'une factory.',
        'App\Http\Resources\BookingResource::offer_rank' => '`when()` sur un rang que seul `BookingCustomerFacts::prime()` '
            .'pose (TCK-2870) : un ENTIER (`(int)`), jamais une date.',
        'App\Http\Resources\BookingResource::other_pending_on_property' => '`when()` sur un compte que seul '
            .'`BookingCustomerFacts::prime()` pose (TCK-2870) : un ENTIER (`(int)`), jamais une date.',
        'App\Http\Resources\BookingResource::property_has_public_page' => '`when()` sur `avecPagePublique()`, posé par la seule '
            .'fiche (TCK-3781) : un BOOLÉEN, jamais une date. `PagePubliqueDuBienTest`.',
        'App\Http\Resources\BookingResource::property_visits_count' => '`when()` sur un compte que seul '
            .'`BookingCustomerFacts::prime()` pose (TCK-2870) : un ENTIER (`(int)`), jamais une date.',
        // TCK-2874
        'App\Http\Resources\BookingResource::stage_change' => '`when()` au seul personnel de l\'agence, sur le '
            .'`metadata.stage_change` qu\'écrit l\'acceptation (`AcceptanceStageChange::forBooking`) : `from` et `to` sont des '
            .'valeurs d\'enum, `at`, `undoable_until` et `undone_at` passent par `toIso8601String()` (instants, forme d\'ADR-0018) ; '
            .'la forme exacte est vérifiée par `BookingAcceptanceStageTest`. Le sujet du parcours vient d\'une factory, sans acceptation.',
        // TCK-2593
        'App\Http\Resources\BookingResource::visits_on_property' => '`when()` sur un compte que seul '
            .'`BookingCustomerFacts::prime()` pose (index et présentation de `BookingController`, TCK-2593) : un ENTIER '
            .'(`(int)`, visites terminées du client sur le bien), jamais une date. Le sujet vient d\'une factory.',
        // TCK-2967 (ADR-0128 § 7) — les cinq clés de la boîte, toutes sous `whenHas('boite_file')`.
        // TCK-2969 — sur demande (`forViewer`) : la liste des engagements d'un fil et la relecture de leur carte.
        'App\Http\Resources\CommitmentResource::abilities' => '`when()` sur un lecteur passé par `forViewer()` (TCK-2969) : '
            .'`confirm`, `cancel`, deux booléens, jamais une date.',
        // TCK-2987 — au seul personnel actif de l'agence du fil (`FiabiliteDesEngagements`).
        'App\Http\Resources\ConversationContextResource::commitments_records' => '`when()` sur un appelant personnel actif '
            .'de l\'agence du fil (TCK-2987) : `{user_id: {kept, late}}`, deux ENTIERS par participant, jamais une date.',
        // TCK-2981 — au seul personnel actif de l'agence du fil (`PontDesParticipants`).
        'App\Http\Resources\ConversationContextResource::pont' => '`when()` sur un appelant personnel actif de l\'agence '
            .'du fil (TCK-2981) : par participant, ses instants (`accord_at`, `opposition_at`, `fenetre_jusqu_a`) passent par `iso()`.',
        'App\Http\Resources\ConversationContextResource::pont_fiche' => '`when()` sur un appelant personnel actif de l\'agence '
            .'du fil (TCK-2981) : la fiche sans compte du bail, son instant `opposition_at` passe par `iso()`.',
        'App\Http\Resources\ConversationResource::attend_depuis' => "`whenHas('boite_file')` — la boîte de pilotage, calculée par la seule liste "
            .'(`FileDuFil::selectionner()` dans `ConversationController::index`) ; le sujet vient d\'une factory, pas '
            .'de cette requête. Une DATE, par `iso()` (cast `datetime` posé par `withCasts`) : '
            .'`ListeDeLaBoiteTest` et `FileDuFilTest` en assertent la forme `2026-11-18T10:01:00+00:00`.',
        // TCK-2974 (ADR-0131 § 3) — le copilote, posé en lot par la liste et par `show`.
        'App\Http\Resources\ConversationResource::copilote' => "`whenHas('copilote')` — posé par la seule liste et par `show` "
            .'(`ConversationController::poserLeCopilote()`) ; le sujet vient d\'une factory, pas de cette requête. Un '
            .'`false`, ou `{fonctions: {<fonction>: {active, raison}}}` : des booléens et des codes, jamais une date.',
        'App\Http\Resources\ConversationResource::en_attente_de' => "`whenHas('boite_file')` — la boîte de pilotage, calculée par la seule liste "
            .'(`FileDuFil::selectionner()` dans `ConversationController::index`) ; le sujet vient d\'une factory, pas '
            .'de cette requête. Une liste d\'IDENTIFIANTS entiers, jamais une date.',
        // TCK-2971 (ADR-0130 § 5) — l'engagement le plus pressant du fil.
        'App\Http\Resources\ConversationResource::engagement' => "`whenHas('boite_file')` — la boîte de pilotage, calculée par la seule liste "
            .'(`FileDuFil::selectionner()`) ; le sujet vient d\'une factory, pas de cette requête. `{id, title, holder_id, '
            .'due_at, etat}` : `due_at` est une DATE, par `iso()` (`ConversationResource::engagementPressant()`), dont '
            .'`FileRetardTest::test_le_beneficiaire_client_voit_retard` asserte la forme.',
        'App\Http\Resources\ConversationResource::file' => "`whenHas('boite_file')` — la boîte de pilotage, calculée par la seule liste "
            .'(`FileDuFil::selectionner()` dans `ConversationController::index`) ; le sujet vient d\'une factory, pas '
            .'de cette requête. Une valeur de `FileDuFil::FILES`, jamais une date.',
        'App\Http\Resources\ConversationResource::handled_at' => "`whenHas('boite_file')` — la boîte de pilotage, calculée par la seule liste "
            .'(`FileDuFil::selectionner()` dans `ConversationController::index`) ; le sujet vient d\'une factory, pas '
            .'de cette requête. Une DATE, par `iso()` (cast `datetime` posé par `withCasts`) : '
            .'`FileDuFilTest::test_traite_puis_nouveau_message` en asserte la forme.',
        // TCK-2971 (ADR-0130 § 5) — la file « Retard ».
        'App\Http\Resources\ConversationResource::retard_depuis' => "`whenHas('boite_file')` — la boîte de pilotage, calculée par la seule liste "
            .'(`FileDuFil::selectionner()` dans `ConversationController::index`) ; le sujet vient d\'une factory, pas '
            .'de cette requête. Une DATE, par `iso()` (cast `datetime` posé par `withCasts`) : '
            .'`FileRetardTest::test_le_beneficiaire_client_voit_retard` en asserte la forme.',
        'App\Http\Resources\ConversationResource::snoozed_until' => "`whenHas('boite_file')` — la boîte de pilotage, calculée par la seule liste "
            .'(`FileDuFil::selectionner()` dans `ConversationController::index`) ; le sujet vient d\'une factory, pas '
            .'de cette requête. Une DATE, par `iso()` (cast `datetime` posé par `withCasts`) : '
            .'`FileDuFilTest::test_rappel_futur_puis_echu` en asserte la forme.',
        'App\Http\Resources\ConversationResource::unread_count' => "`whenHas('unread_count')` — un compteur ENTIER "
            .'(`(int)`), jamais une date. Il vient du seul `withCount` de `ConversationController::index` '
            .'(TCK-579) ; le sujet vient d\'une factory, pas de cette requête.',
        // TCK-3049 — la console des crédits seule (`AdminCreditWalletController::show`).
        'App\Http\Resources\Credits\CreditLotResource::expired_credits' => "`whenHas('expired_credits')` — un compte ENTIER "
            .'de crédits (`(int)`), jamais une date. Il ne vient que du `selectRaw` de `AdminCreditWalletController::show` ; '
            .'le sujet vient d\'une factory, pas de cette requête.',
        // TCK-2924
        'App\Http\Resources\Credits\CreditLotResource::state' => "`whenHas('state')` — `spent` ou `expired`, une "
            .'chaîne de `CreditLot::stateSql()` (TCK-2924), jamais une date. Elle ne vient que du `addSelect` de '
            .'`CreditLotController::index` ; le sujet vient d\'une factory, pas de cette requête.',
        // TCK-3049 — la console des crédits seule (`AdminCreditWalletController::show`).
        'App\Http\Resources\Credits\CreditMovementResource::balance_after' => "`whenHas('balance_after')` — un solde ENTIER "
            .'(`(int)`), jamais une date. Il ne vient que de la fenêtre SQL de `AdminCreditWalletController::show`.',
        'App\Http\Resources\CustomerResource::bookings_count' => "`when()` sur l'attribut `bookings_count` (TCK-2589, `include=bookingsCount`) — "
            .'un compteur ENTIER, jamais une date. Même raison que `tasks_count`.',
        'App\Http\Resources\CustomerResource::leases_count' => "`when()` sur l'attribut `leases_count` (TCK-2589, `include=leasesCount`) — "
            .'un compteur ENTIER, jamais une date. Même raison que `tasks_count`.',
        'App\Http\Resources\CustomerResource::tasks_count' => "`whenCounted('tasks')` — un compteur ENTIER, jamais une date. "
            .'Il exige un `withCount()` sur la requête ; le sujet vient d\'une factory, pas d\'un contrôleur.',
        'App\Http\Resources\CustomerResource::visits_count' => "`whenCounted('visits')` (TCK-2588, `include=visitsCount`) — "
            .'un compteur ENTIER, jamais une date. Même raison que `tasks_count`.',
        // TCK-2773 (ADR-0099, amendement du 2026-11-13) — les auteurs d'un document jugés pour le lecteur, sur
        // la fiche seule : `when()` sur `avecAuteurs()` (show, store, verify, visibility de `DocumentController`)
        // ou sur `avecJuge()` (les versions de `DocumentVersionController`, et celles de la fiche). Le parcours
        // résout la ressource seule, sans juge. Chacune vaut `{name: string|null, role: string|null}` ou `null`
        // (`AuteurDuDocument::de()`) : un nom ou un code de rôle, jamais une date.
        // TCK-2841 (ADR-0099, amendement du 2026-11-14) — le bail porteur d'une ligne de liste, lu sur le
        // `documentable` que `DocumentResource::page()` charge : `{id: int, reference_number: string|null,
        // status: string}` (`enumValue`), jamais une date. Le parcours résout la ressource seule, sans porteur chargé.
        // TCK-2895 (ADR-0099, amendement du 2026-11-15, § 7) — le contexte de la fiche : `{property: {id, title,
        // neighborhood}|null, lease: {id, reference_number, tenant_name}|null}` ou `null`, jamais une date.
        'App\Http\Resources\DocumentResource::context' => '`when()` sur `avecAuteurs()` (TCK-2895) : `{property: {id, title, '
            .'neighborhood}, lease: {id, reference_number, tenant_name}}` ou `null`, jamais une date. Le parcours ne passe pas par la fiche.',
        'App\Http\Resources\DocumentResource::lease' => '`when()` sur un porteur `Lease` chargé (TCK-2841) : `{id, '
            .'reference_number, status}`, jamais une date. Le parcours ne charge pas le porteur.',
        'App\Http\Resources\DocumentResource::uploaded_by_person' => '`when()` sur `avecAuteurs()` (TCK-2773) : `{name, role}` '
            .'ou `null` (`AuteurDuDocument::de()`), jamais une date. Le parcours ne passe pas par la fiche.',
        'App\Http\Resources\DocumentResource::verified_by_person' => '`when()` sur `avecAuteurs()` (TCK-2773) : `{name, role}` '
            .'ou `null`, jamais une date. Même raison que `uploaded_by_person`.',
        'App\Http\Resources\DocumentVersionResource::uploaded_by_person' => '`when()` sur `avecJuge()` (TCK-2773), que seuls '
            .'`DocumentVersionController` et la fiche posent : `{name, role}` ou `null`, jamais une date.',
        'App\Http\Resources\InventoryResource::abilities' => '`when()` sur le lecteur de `forViewer()` (P189.02) : '
            .'un booléen, jamais une date.',
        'App\Http\Resources\InventoryResource::can_sign_as' => '`when()` sur un lecteur posé par `forViewer()`, '
            .'que seul `InventoryController::show` appelle (TCK-596) : une liste de rôles (`tenant`, `landlord`), '
            .'jamais une date.',
        'App\Http\Resources\InventoryResource::content_version' => '`when()` sur un lecteur posé par `forViewer()` '
            .'(P367.01) : une empreinte SHA-256, jamais une date.',
        // TCK-2648 — les parties et les signataires nommés de la fiche, sous `forViewer()` seulement (rangés
        // dans l'ordre alphabétique, autour de `sign_on_behalf_of`).
        'App\Http\Resources\InventoryResource::landlord' => '`when()` sur le lecteur de `forViewer()` (TCK-2648) : '
            .'un identifiant et un nom, jamais une date.',
        'App\Http\Resources\InventoryResource::owner_signed_by' => '`when()` sur le lecteur de `forViewer()` (TCK-2648) : '
            .'un identifiant et un nom, jamais une date.',
        'App\Http\Resources\InventoryResource::owner_signed_on_behalf_of' => '`when()` sur le lecteur de `forViewer()` (TCK-2648) : '
            .'un identifiant et un nom, jamais une date.',
        // TCK-2913 — le membre du personnel qui a recueilli sur place la signature du bailleur, et les
        // destinataires de l'envoi du PDF : sous `forViewer()` seulement.
        'App\Http\Resources\InventoryResource::owner_signed_via' => '`when()` sur le lecteur de `forViewer()` (TCK-2913) : '
            .'un identifiant et un nom, jamais une date.',
        'App\Http\Resources\InventoryResource::pdf_sent_to' => '`when()` sur le lecteur de `forViewer()` (TCK-2913) : '
            .'une liste d\'identifiants et de noms, jamais une date (la date est `pdf_sent_at`, émise par `iso()`).',
        'App\Http\Resources\InventoryResource::sign_on_behalf_of' => '`when()` sur le même lecteur que `can_sign_as` '
            .'(TCK-596) : un identifiant et un nom, jamais une date.',
        'App\Http\Resources\InventoryResource::tenant' => '`when()` sur le lecteur de `forViewer()` (TCK-2648) : '
            .'un identifiant, un nom et un prénom, jamais une date.',
        'App\Http\Resources\InventoryResource::tenant_signed_via' => '`when()` sur le lecteur de `forViewer()` (TCK-2648) : '
            .'un identifiant et un nom, jamais une date.',
        'App\Http\Resources\InvitationResource::abilities' => '`when()` sur un appelant connu ET une invitation née '
            .'d\'une fiche client (TCK-2668, D1) — le parcours n\'a ni l\'un ni l\'autre. Deux booléens (`resend`, '
            .'`revoke`), jamais une date.',
        'App\Http\Resources\InvoiceResource::abilities' => '`when()` sur le lecteur de `forViewer()` (TCK-3011, ADR-0139) : '
            .'`send`, `mark_paid`, `cancel`, `pay`, quatre booléens, jamais une date.',
        'App\Http\Resources\KycDossierResource::reviewer' => '`when(console)` (TCK-3708) : '
            .'un identifiant ENTIER et un nom (`Decideur::nom()`), jamais une date.',
        'App\Http\Resources\KycDossierResource::shared_identifiers' => '`when(super-admin)` — même forme, même absence de date (TCK-601).',
        'App\Http\Resources\LeaseResource::abilities' => '`when()` sur le lecteur de `forViewer()` (P152.02) : '
            .'quatre booléens, jamais une date.',
        'App\Http\Resources\LeaseResource::agency_suspension' => '`when()` sur le même lecteur que `abilities` (TCK-3617) : `null` '
            .'ou deux textes, le contact de l\'assistance, jamais une date.',
        'App\Http\Resources\LeaseResource::can_activate_on_paper' => '`when()` sur le même lecteur (VERIF-596 M1) : '
            .'un booléen, jamais une date.',
        'App\Http\Resources\LeaseResource::can_request_signature' => '`when()` sur un lecteur posé par `forViewer()`, '
            .'que seuls `LeaseController::show` et `LeaseSignatureController` appellent (TCK-596 §4B) : un booléen, jamais une date.',
        'App\Http\Resources\LeaseResource::can_sign_as' => '`when()` sur le même lecteur (TCK-596 §4B) : une liste de rôles '
            .'(`tenant`, `landlord`), jamais une date.',
        'App\Http\Resources\LeaseResource::conclusion_refusal' => '`when()` sur le lecteur qui gère le bail (TCK-3783) : un '
            .'CODE de refus ou `null`, jamais une date. `BailSurUnBienFermeTest`.',
        'App\Http\Resources\LeaseResource::early_termination_penalty_applies' => '`when()` sur le même lecteur, au détail '
            .'seul (TCK-3863) : un BOOLÉEN (`penaltyApplies(): bool`), jamais une date. `LeaseContractTermsTest`.',
        'App\Http\Resources\LeaseResource::early_termination_penalty_months' => '`when()` sur le même lecteur posé par '
            .'`forViewer()` (P98.05, TCK-1166) : un nombre de mois ENTIER (`penaltyMonthsFor(): int`), jamais une date.',
        'App\Http\Resources\LeaseResource::early_termination_requested_by_party' => '`when()` sur le même lecteur posé par '
            .'`forViewer()` (TCK-3902) : un code de partie (`tenant`, `landlord`, `agency`) ou `null`, jamais une date. `GestesDuBailTest`.',
        // TCK-2764 r1 (2881df543) — déclarée ici par back-4 (TCK-2648) : la garde rougissait sur HEAD sans elle.
        'App\Http\Resources\LeaseResource::has_inventory' => '`when()` sur le lecteur d\'`origin_booking` (qui peut '
            .'abandonner le brouillon) : un booléen, jamais une date.',
        'App\Http\Resources\LeaseResource::missing_rent_months' => '`when()` sur le même lecteur posé par `forViewer()` '
            .'(TCK-3758) : une liste de mois `AAAA-MM`, jamais une date ; sa forme est gardée par `ExtendOpenEndedSchedulesJobTest`.',
        // TCK-2906 — une DATE, comme `sponsored_until` : sa forme est gardée ailleurs.
        'App\Http\Resources\LeaseResource::next_revision_date' => '`when()` sur le lecteur posé par `forViewer()` (TCK-2906), '
            .'que seul `LeaseController::show` appelle. C\'EST une date de calendrier (`RentReviewSchedule::nextRevisionDate()`), '
            .'émise par `$this->calendarDate()` au format `2027-07-01`, ou `null` : sa forme est gardée par '
            .'`scripts/check-resource-date-format.mjs` et par la valeur exacte de `Tests\Feature\Lease\LeaseNextRevisionDateTest`.',
        'App\Http\Resources\LeaseResource::origin_booking' => '`when()` sur le même lecteur posé par `forViewer()` et '
            .'sur `can(\'abandon\')` (TCK-2764) : `{id, status}` de la réservation d\'origine, un entier et la valeur de '
            .'`BookingStatus`, ou `null` ; jamais une date.',
        'App\Http\Resources\LeaseResource::rent_review_cap_pct' => '`when()` sur le même lecteur posé par `forViewer()` '
            .'(TCK-2642) : un pourcentage (`RentReviewService::maxPctFor(): float`), jamais une date.',
        // TCK-3756 — deux DATES, dont la forme est gardée ailleurs.
        'App\Http\Resources\LeaseResource::sale_settlement' => '`when()` sur le même lecteur (TCK-4062) : quatre montants, '
            .'aucune date — `PrixDeVente::etat()`.',
        'App\Http\Resources\LeaseResource::settlement' => '`when()` sur le même lecteur posé par `forViewer()` : '
            .'`rent_settled_until` par `$this->calendarDate()` et `declared_at` par `$this->iso()`, que garde '
            .'`scripts/check-resource-date-format.mjs`, ou `null`.',
        'App\Http\Resources\LeaseResource::settlement_question' => '`when()` sur le même lecteur (TCK-3756) : deux mois `AAAA-MM` '
            .'et deux booléens, ou `null`, jamais une date.',
        'App\Http\Resources\LeaseResource::special_conditions' => '`when()` sur le même lecteur posé par `forViewer()` '
            .'(TCK-3552) : le texte des conditions particulières, ou `null`, jamais une date.',
        'App\Http\Resources\LeaseResource::terms' => '`when()` sur le même lecteur posé par `forViewer()` '
            .'(TCK-3552) : le texte des conditions générales, ou `null`, jamais une date.',
        // TCK-2959 — sur un événement : le lecteur figure-t-il dans `action_for` ?
        'App\Http\Resources\MessageResource::action_attendue' => '`when()` sur un message `event` (TCK-2959) : un booléen '
            .'(`EvenementsDuFil::actionAttenduePar(): bool`), jamais une date ; `NonLusDesEvenementsTest` le relit.',
        // TCK-2958 — sur une carte ou un événement : l'objet relu par `ObjetsDesMessages`.
        // TCK-2980 (ADR-0132 § 4) — rendu au seul personnel de l'agence du fil et à l'auteur, lecteur authentifié.
        // TCK-2982
        'App\Http\Resources\MessageResource::action_links' => '`when()` sur une page de messages lue par le personnel actif du fil, '
            .'pour un porteur de lien d\'action (TCK-2982) : ses instants passent par `instantOnWire`.',
        'App\Http\Resources\MessageResource::channel' => '`when()` sur le lecteur de la requête (TCK-2980) : le canal du message, '
            .'une chaîne courte (`app`, `whatsapp`), jamais une date.',
        'App\Http\Resources\MessageResource::object' => '`when()` sur un message `card`/`event` (TCK-2958) : la projection '
            .'d\'une ressource dont les dates sortent déjà par `iso()`/`calendarDate()` (tenues par leurs propres entrées), '
            .'ou `{indisponible: true}` ; `RelectureDesObjetsTest` la compare au `show` valeur pour valeur.',
        // TCK-2981
        'App\Http\Resources\MessageResource::relays' => '`when()` sur une page de messages lue par le personnel actif du fil '
            .'(TCK-2981) : par destinataire, son instant `at` passe par `instantOnWire`.',
        // TCK-2976
        'App\Http\Resources\MessageResource::transcription' => '`when()` sur un message `audio` lu par le personnel servi par le copilote (TCK-2976) : '
            .'`{etat, texte?, langue?, code?}`, aucune date.',
        'App\Http\Resources\PropertyCollaboratorResource::commission_share' => '`when()` sur `partsLisibles()` (P241.01, '
            .'TCK-2364) : réservée à qui peut fixer les conditions de commission, absente pour le bailleur. Le cast `decimal:2` '
            .'du modèle, une chaîne numérique, jamais une date.',
        'App\Http\Resources\PropertyResource::abilities' => '`when()` sur le détail lu par un appelant connu (TCK-999), '
            .'ou sur les gestes posés par le contrôleur (TCK-3129) : des booléens, jamais une date.',
        'App\Http\Resources\PropertyResource::owner_profile_id' => '`when()` sur le détail lu par un appelant connu (TCK-2639) : '
            .'un identifiant ENTIER (le profil de bailleur que la fiche ouvrirait) ou nul, jamais une date.',
        'App\Http\Resources\PropertyResource::pending_owner' => '`when()` sur `pending_owner_profile_id` et la lecture du '
            .'personnel (TCK-1000) : un identifiant ENTIER et un nom, jamais une date.',
        'App\Http\Resources\PropertyResource::platform_hold' => '`when()` sur le détail lu par un appelant connu (TCK-4020) : '
            .'nul, ou un objet qui ne porte que `reason_code`, un code de la liste des motifs, jamais une date.',
        'App\Http\Resources\PropertyResource::primary_contact_source' => '`when()` refusé sur `public.*` (TCK-603, '
            .'ADR-0059 §6) — or la route du second appelant répond « oui » à tout `routeIs()`, `public.*` compris. '
            .'Un vocabulaire fermé (`designated`, `invitation_order`, `owner`, `null`), jamais une date.',
        // TCK-2638 (lot B2) — ⚠ la SEULE entrée de cette liste qui porte une date : sa forme est gardée ailleurs.
        'App\Http\Resources\PropertyResource::sponsored_until' => '`when()` sur un appelant connu (refusé sur `public.*`), '
            .'les seules routes `properties.index` / `properties.show`, et le personnel de l\'agence du bien ou son bailleur '
            .'(vérification adverse d1) — or la route du second appelant répond « oui » à `public.*`, et le premier n\'a pas '
            .'de route. C\'EST une date (fin du boost, cast `datetime`), émise par `$this->iso()` : sa forme est gardée par '
            .'`scripts/check-resource-date-format.mjs` (suffixe `_until`, ajouté pour elle) et par la valeur exacte '
            .'`2026-11-18T23:59:59+00:00` de `Tests\Feature\Property\BoostEnCoursDansLaListeTest`.',
        'App\Http\Resources\PropertyVisitResource::abilities' => '`when()` sur la seule visite de la route (P152.04) : '
            .'un booléen, jamais une date.',
        'App\Http\Resources\PropertyVisitResource::agency_suspension' => '`when()` sur le même lecteur que `abilities` (TCK-3617) : `null` '
            .'ou deux textes, le contact de l\'assistance, jamais une date.',
        // TCK-2849 — sur la visite de la route, ou nommée dans `fields[property_visits]` : un `bool`.
        'App\Http\Resources\PropertyVisitResource::can_confirm' => '`when()` sur la visite de la route ou sur demande '
            .'(`fields[property_visits]=…,can_confirm`, TCK-2849) : un booléen (`peutConfirmer`), jamais une date.',
        'App\Http\Resources\PropertyVisitResource::follow_up_task' => '`when()` sur la seule visite de la route, pour le personnel '
            .'(TCK-4040). `{due_at}` : C\'EST une date (échéance, cast `datetime`), émise par `$this->iso()` : sa forme est gardée par '
            .'`scripts/check-resource-date-format.mjs` et par la valeur exacte de `Tests\Feature\Crm\RelanceDeLaVisiteTest`.',
        'App\Http\Resources\PropertyVisitResource::property_has_public_page' => '`when()` sur la seule visite de la route '
            .'(TCK-3781) : un BOOLÉEN, jamais une date. `PagePubliqueDuBienTest`.',
        'App\Http\Resources\PropertyVisitResource::property_no_longer_available' => '`when()` sur la seule visite de la route '
            .'(TCK-3855) : un BOOLÉEN, jamais une date. `CreneauxDeLaVisiteTest`.',
        'App\Http\Resources\ReviewResource::decided_by' => '`when()` sur le personnel de l\'agence de l\'avis (TCK-3708) : '
            .'un identifiant ENTIER et un nom (`Decideur::nom()`), jamais une date.',
        'App\Http\Resources\ReviewResource::reported_count' => '`when(viewReports)` (TCK-2722) : même lecteur que '
            .'`risk`, que le parcours n\'atteint pas. Un compteur ENTIER (`(int)`), jamais une date.',
        'App\Http\Resources\ReviewResource::risk' => '`when(viewReports)` (TCK-2672) : le parcours ne lit pas en '
            .'modérateur de l\'avis. `{level, reasons}`, deux vocabulaires fermés (`high|low`, codes), jamais une date.',
        'App\Http\Resources\ServiceProviderBillResource::abilities' => '`when()` sur les gestes posés par `avecGestes()` '
            .'(TCK-3135) : `validate`, `reject`, `pay`, `recharge`, `submit`, des booléens, jamais une date.',
        'App\Http\Resources\ServiceProviderBillResource::decided_by' => '`when()` sur le personnel de l\'agence de la facture (TCK-3708) : '
            .'un identifiant ENTIER et un nom (`Decideur::nom()`), jamais une date.',
    ];

    /** Profondeur maximale du parcours — un garde-fou contre un graphe cyclique, pas une limite métier. */
    private const PROFONDEUR_MAX = 8;

    /**
     * **La garde qui empêche le dispositif de se vider en silence.**
     *
     * Une ressource nouvelle que ni la convention `<Modele>Resource`, ni les modèles explicites,
     * ni les recettes sur mesure, ni les non-énumérables ne couvrent fait rougir ICI — sans quoi
     * elle sortirait du périmètre sans que rien ne l'annonce, et le vert des autres tests
     * continuerait de s'afficher. Symétriquement, une entrée de registre qui ne correspond plus à
     * un fichier réel rougit aussi : *une autorisation qui survit à son motif est le mécanisme par
     * lequel une liste d'exemptions devient une passoire.*
     */
    public function test_le_registre_suit_encore_l_arborescence_des_ressources(): void
    {
        $anomalies = ResourceInventory::anomaliesDuRegistre();

        $this->assertSame(
            [],
            $anomalies,
            "Le registre de Tests\\Support\\ResourceInventory ne décrit plus l'arborescence :\n  - "
            .implode("\n  - ", $anomalies),
        );

        // Non-vacuité : un registre parfaitement cohérent avec un dossier VIDE serait vert.
        $this->assertGreaterThanOrEqual(
            40,
            count(ResourceInventory::toutes()),
            'app/Http/Resources/ ne rend plus le nombre de ressources attendu — '
            .'44 concrètes mesurées le 2026-08-22. Le parcours ne mesure plus ce qu\'il prétend.',
        );
    }

    /**
     * **AC2 par la valeur : rien de ce qui EST une date ne sort sous une autre forme.**
     *
     * Chaque ressource énumérable est instanciée sur un sujet dont TOUTES les colonnes de type
     * date/datetime portent l'instant ou le jour de référence — lus dans le conteneur par
     * `getCasts()`, jamais devinés. La sortie de `resolve()` est ensuite parcourue
     * RÉCURSIVEMENT : `ConditionallyLoadsAttributes::filter()` ne descend que dans les
     * `MergeValue` et les `JsonResource`, jamais dans un tableau PHP nu — un Carbon imbriqué dans
     * un tableau littéral survit donc à `resolve()`, et c'est le cas de `CustomerResource:52` et
     * `KycDossierResource:34`.
     */
    public function test_aucune_ressource_n_emet_de_date_hors_des_deux_formes_d_adr_0018(): void
    {
        $requete = Request::create('/', 'GET');
        $utilisateur = User::factory()->create();

        $violations = [];
        $datesConformes = 0;
        $ressourcesParcourues = 0;
        /** @var array<string,bool> $vues */
        $vues = [];

        // **Deuxième appelant : une requête dont la route répond « oui » à tout `routeIs()`.**
        // Huit clés de `PropertyResource` — dont `documents`, `photos` et `price_history`, qui
        // portent des dates imbriquées — ne sont émises que sur les routes de DÉTAIL. Une seule
        // variante de requête laisserait donc ces branches non exécutées, et l'inventaire les
        // compterait comme « pas de date » alors qu'il ne les a pas regardées.
        $routeQuiDitOui = new class(['GET'], '/', []) extends Route
        {
            public function named(...$patterns): bool
            {
                return true;
            }
        };

        $detail = Request::create('/', 'GET');
        $detail->setRouteResolver(fn () => $routeQuiDitOui);

        foreach (ResourceInventory::enumerables() as $resource) {
            foreach (ResourceSubjects::pour($resource, $utilisateur) as $etiquette => $sujet) {
                foreach (['liste' => $requete, 'détail' => $detail] as $variante => $appelant) {
                    $this->activerLAppelant($appelant, $utilisateur);

                    $instance = ResourceSubjects::commeLeControleur(new $resource($sujet));
                    $declarees = (array) $instance->toArray($appelant);
                    $sortie = $instance->resolve($appelant);

                    foreach (array_keys($declarees) as $cle) {
                        $vues["{$resource}::{$cle}"] ??= false;
                    }

                    foreach (array_keys($sortie) as $cle) {
                        $vues["{$resource}::{$cle}"] = true;
                    }

                    $this->parcourir(
                        $sortie,
                        $resource,
                        "{$etiquette}/{$variante}",
                        '',
                        0,
                        $violations,
                        $datesConformes,
                        $appelant,
                    );

                    $ressourcesParcourues++;
                }
            }
        }

        $this->assertSame(
            [],
            $violations,
            "Des dates sortent hors des deux formes d'ADR-0018 :\n  - ".implode("\n  - ", $violations),
        );

        // ── Ce que le parcours n'a PAS regardé, et qui doit rester écrit ─────────────────────────
        //
        // Une clé déclarée par `toArray()` mais filtrée par `resolve()` dans TOUTES les résolutions
        // est une branche que l'inventaire n'a jamais exécutée : il ne peut rien dire de ce qu'elle
        // émettrait. Sans cette assertion, ce trou grandirait en silence à chaque `when*()` ajouté —
        // et le vert des lignes ci-dessus continuerait de s'afficher, ce qui est exactement le
        // motif pour lequel AC2 a été décoché le 2026-08-20.
        $jamaisEmises = array_keys(array_filter($vues, fn (bool $vue) => ! $vue));
        sort($jamaisEmises);

        $this->assertSame(
            array_keys(self::CLES_JAMAIS_ATTEINTES),
            $jamaisEmises,
            "L'ensemble des clés que le parcours n'atteint jamais a changé. Toute entrée nouvelle "
            .'est une branche dont ce test ne sait RIEN — la rendre atteignable, ou l\'inscrire dans '
            .'CLES_JAMAIS_ATTEINTES avec la raison écrite et la vérification qu\'elle ne porte pas de date.',
        );

        // ── Non-vacuité — sans ces deux planchers, un `resolve()` qui rendrait `[]` passerait ────
        $this->assertGreaterThanOrEqual(
            90,
            $ressourcesParcourues,
            'Moins de résolutions parcourues qu\'au 2026-08-22 (96 : 44 ressources → 48 sujets, '
            .'ProfileResource comptant pour ses cinq profils polymorphes, × 2 variantes d\'appelant). '
            .'Le parcours a perdu de la portée.',
        );

        $this->assertGreaterThanOrEqual(
            360,
            $datesConformes,
            "Le parcours n'a vu que {$datesConformes} dates conformes, contre 386 mesurées le "
            .'2026-08-22 (la garde statique, elle, compte 146 CLÉS de date — les deux nombres ne '
            .'se comparent pas : celui-ci compte des VALEURS, tableaux imbriqués inclus). '
            .'Un inventaire qui ne trouve plus ses dates est vert pour la mauvaise raison — '
            .'c\'est le défaut exact qui a fait décocher AC2 le 2026-08-20.',
        );
    }

    /**
     * Rend `$appelant` courant pour la ressource qu'on s'apprête à résoudre.
     *
     * Deux choses, et **l'ORDRE des deux est load-bearing — l'inverse est silencieux.**
     * `MediaResource::conversionUrl()` lit `request()`, le helper GLOBAL et non son argument : il
     * faut donc lier l'instance au conteneur. Or `Application::instance()` déclenche les rappels de
     * rebinding, et `AuthServiceProvider::registerRequestRebindHandler()` REMPLACE à cette occasion
     * le résolveur d'utilisateur de la requête par celui du garde. Poser `setUserResolver()` avant
     * cette liaison le fait donc écraser : `$request->user()` redevient `null`, et les quatre clés
     * que `PropertyResource` conditionne à un appelant authentifié — dont TROIS DATES — quittent la
     * sortie sans que rien ne rougisse.
     *
     * Mesuré le 2026-08-22 : dans le mauvais ordre le parcours voit 176 dates, dans le bon 191.
     */
    private function activerLAppelant(Request $appelant, User $utilisateur): void
    {
        $this->app->instance('request', $appelant);
        $appelant->setUserResolver(fn () => $utilisateur);
    }

    /**
     * Le parcours récursif d'une sortie de ressource.
     *
     * @param  array<int,string>  $violations
     */
    private function parcourir(
        mixed $valeur,
        string $resource,
        string $etiquette,
        string $chemin,
        int $profondeur,
        array &$violations,
        int &$datesConformes,
        Request $requete,
    ): void {
        if ($profondeur > self::PROFONDEUR_MAX) {
            return;
        }

        $ou = $chemin === '' ? '(racine)' : $chemin;

        if ($valeur instanceof DateTimeInterface) {
            $violations[] = "{$resource} [{$etiquette}] → {$ou} : objet ".$valeur::class
                .' NON CONVERTI. Sérialisé par Laravel, il rendra `2026-08-17T12:34:56.000000Z` — '
                .'passer par $this->iso() ou $this->calendarDate().';

            return;
        }

        if (is_string($valeur)) {
            $ecart = WireDateForm::ecart($valeur);

            if ($ecart !== null) {
                $violations[] = "{$resource} [{$etiquette}] → {$ou} : « {$valeur} » — {$ecart}. "
                    .'Attendu : `2026-08-17T12:34:56+00:00` (instant) ou `2026-08-17` (jour calendaire).';
            } elseif (WireDateForm::estConforme($valeur) && WireDateForm::ressembleAUneDate($valeur)) {
                $datesConformes++;
            }

            return;
        }

        if (is_array($valeur)) {
            foreach ($valeur as $cle => $enfant) {
                $this->parcourir(
                    $enfant, $resource, $etiquette,
                    $chemin === '' ? (string) $cle : "{$chemin}.{$cle}",
                    $profondeur + 1, $violations, $datesConformes, $requete,
                );
            }

            return;
        }

        // Une ressource imbriquée n'est résolue qu'au moment de la réponse : on la résout ici.
        if ($valeur instanceof JsonResource) {
            $this->parcourir(
                $valeur->resolve($requete), $resource, $etiquette, $chemin,
                $profondeur + 1, $violations, $datesConformes, $requete,
            );

            return;
        }

        // Un modèle laissé brut dans la sortie est sérialisé par `Model::serializeDate()`, donc
        // en `…T12:34:56.000000Z` : on descend dedans plutôt que de l'ignorer.
        if ($valeur instanceof Model || $valeur instanceof Collection || $valeur instanceof Arrayable) {
            $this->parcourir(
                $valeur->toArray(), $resource, $etiquette, $chemin,
                $profondeur + 1, $violations, $datesConformes, $requete,
            );

            return;
        }

        if ($valeur instanceof JsonSerializable) {
            $this->parcourir(
                $valeur->jsonSerialize(), $resource, $etiquette, $chemin,
                $profondeur + 1, $violations, $datesConformes, $requete,
            );
        }
    }

    /**
     * **La reconnaissance de forme est elle-même une garde : elle doit être éprouvée.**
     *
     * Un test d'inventaire dont le détecteur ne détecte rien est vert sur tout. Les quatre formes
     * ci-dessous sont celles que le dépôt a réellement payées, plus deux variantes voisines.
     */
    public static function formesInterdites(): array
    {
        return [
            'Carbon::toISOString' => ['2026-08-17T12:34:56.000000Z'],
            'chaîne SQL brute' => ['2026-08-17 12:34:56'],
            'suffixe Z sans microsecondes' => ['2026-08-17T12:34:56Z'],
            'jour/mois/année' => ['17/08/2026'],
            'décalage local conservé' => ['2026-08-17T14:34:56+02:00'],
            'sans fuseau du tout' => ['2026-08-17T12:34:56'],
            'RFC 2822' => ['Mon, 17 Aug 2026 12:34:56 +0000'],
            'en toutes lettres' => ['17 August 2026'],
            'heure seule' => ['12:34:56'],
            'jour-mois-année' => ['17-08-2026'],
        ];
    }

    #[DataProvider('formesInterdites')]
    public function test_la_reconnaissance_attrape_les_formes_interdites(string $valeur): void
    {
        $this->assertTrue(
            WireDateForm::ressembleAUneDate($valeur),
            "« {$valeur} » n'est plus reconnue comme une date : l'inventaire deviendrait muet dessus.",
        );

        $this->assertNotNull(
            WireDateForm::ecart($valeur),
            "« {$valeur} » est acceptée comme conforme alors qu'ADR-0018 ne connaît que "
            .'`2026-08-17T12:34:56+00:00` et `2026-08-17`.',
        );
    }

    /**
     * L'autre moitié : une reconnaissance qui crie sur un identifiant finit désarmée pour cause de
     * faux positifs, c'est-à-dire supprimée. Ces valeurs traversent l'API tous les jours.
     */
    public static function valeursQuiNeSontPasDesDates(): array
    {
        return [
            'numéro de version' => ['1.2.3'],
            'version longue' => ['2026.8.17'],
            'uuid' => ['9f1c2f3a-1b2c-4d5e-8f90-0a1b2c3d4e5f'],
            'téléphone sénégalais' => ['+221 77 123 45 67'],
            'montant' => ['150000.00'],
            'identifiant composite' => ['agent:5'],
            'slug' => ['villa-ngor-2026'],
            'référence' => ['REF-2026-08'],
            'url signée' => ['https://takussan.test/kyc/1?expires=1755434096&signature=abc'],
            'phrase contenant une année' => ['Bail signé en 2026 pour 12 mois'],
            'chaîne vide' => [''],
            'iban' => ['SN08SN0100152000048500003035'],
        ];
    }

    #[DataProvider('valeursQuiNeSontPasDesDates')]
    public function test_la_reconnaissance_ne_crie_pas_sur_ce_qui_n_est_pas_une_date(string $valeur): void
    {
        $this->assertFalse(
            WireDateForm::ressembleAUneDate($valeur),
            "« {$valeur} » est prise pour une date : un faux positif désarme la garde plus sûrement "
            .'qu\'un trou, parce qu\'on finit par la retirer.',
        );
    }

    /** Les deux formes d'ADR-0018 sont reconnues comme des dates ET comme conformes. */
    public function test_les_deux_formes_d_adr_0018_sont_conformes(): void
    {
        foreach (['2026-08-17T12:34:56+00:00', '2026-08-17'] as $valeur) {
            $this->assertTrue(WireDateForm::ressembleAUneDate($valeur));
            $this->assertTrue(WireDateForm::estConforme($valeur));
            $this->assertNull(WireDateForm::ecart($valeur));
        }
    }
}
