<?php

namespace App\Services\Lead;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\CustomerNote;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\ContactLeadChannel;
use App\Models\Enums\ContractType;
use App\Models\Enums\CustomerNoteKind;
use App\Models\Enums\CustomerPipelineStage;
use App\Models\Enums\RentPeriod;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use App\Services\Crm\CustomerDuplicateDetector;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Model\CustomerService;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Radar\RadarMandateTakeBack;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * TCK-590 — une demande de contact arrive chez QUELQU'UN.
 *
 * Les deux POST publics (`properties/{slug}/contact-lead`, `agents/{slug}/contact-lead`)
 * écrivaient la piste chacun de leur côté, prévenaient le seul contact principal — et personne
 * quand il n'y en avait pas : la piste était stockée et lue par personne. Le cas n'avait rien
 * d'école : un propriétaire qui supprime son compte laisse ses biens publiés sans destinataire.
 *
 * ## Le destinataire (contrainte 1)
 *
 * {@see PrimaryPropertyContact::for()} reste la seule règle. À défaut, les **admins de l'agence du
 * bien** qui peuvent la lire, puis ses agents qui le peuvent ({@see self::leadRecipientsFor()}, TCK-3439) ; à défaut — pas d'agence, ou personne qui la lise —, la
 * demande est refusée — **409 `lead.contact_unavailable`, avant toute écriture** : une piste que
 * personne ne lira n'est pas une piste, c'est une promesse non tenue au visiteur (décision de la
 * session après la vérification adverse, m3 : jamais de 201 pour une demande que personne ne lira). La demande de visite suit
 * {@see self::recipientsFor()} : tout le personnel la traite, sans capacité `crm.*`.
 */
class ContactLeadService
{
    /** TCK-2884 — le journal d'une demande remise à traiter. */
    public const UNHANDLED_EVENT = 'lead_unhandled';

    public function __construct(
        private readonly CustomerService $customers,
        private readonly NotificationService $notifications,
    ) {}

    /**
     * Qui reçoit une demande de VISITE de ce bien : le contact principal, sinon
     * {@see self::agencyReaders()}. Vide si personne ne la lirait. Une demande de contact suit
     * {@see self::leadRecipientsFor()}.
     *
     * ⚠️ Suppose {@see PrimaryPropertyContact::eagerLoads()} chargés.
     *
     * @return Collection<int,User>
     */
    public function recipientsFor(Property $property): Collection
    {
        $primary = PrimaryPropertyContact::for($property);
        if ($primary !== null) {
            return collect([$primary]);
        }

        return $this->agencyReaders($property->agency_id);
    }

    /**
     * Qui reçoit les visites d'une agence quand le bien n'a pas de contact : ses admins actifs ; à
     * défaut, son personnel actif titulaire de `crm.view_all`, qui lit toute la boîte
     * (`PropertyContactLeadPolicy`).
     *
     * Vérification adverse, passe 2 (n3) — le 409 de m3 ne comptait que les admins : une agence
     * sans admin actif, mais dont les agents lisent toute la boîte, refusait toute demande sur un
     * bien sans contact éligible, quand ces agents l'auraient lue. Le 409 ne vaut que si PERSONNE
     * dans l'agence ne peut la lire.
     *
     * @return Collection<int,User>
     */
    public function agencyReaders(?int $agencyId): Collection
    {
        // Passe 3 (n3′) — la même résolution que `MembershipCapabilityResolver::isStaffAt` : une
        // délégation ACTIVE du rôle compte comme le profil. L'agence dont le seul admin était
        // délégué refusait en 409 une demande que ce délégué lit.
        $admins = $this->adminsEtDelegues($agencyId);
        $agency = $agencyId !== null ? Agency::query()->find($agencyId) : null;
        if ($admins->isNotEmpty() || $agency === null) {
            return $admins;
        }

        return $this->agentsEtDelegues($agency->id)
            ->filter(fn (User $u) => $u->canActAt(Capability::CrmViewAll, $agency))
            ->values();
    }

    /**
     * TCK-3439 (P291.03) — qui reçoit une demande de CONTACT sur ce bien : le contact principal,
     * sinon ceux de l'agence qui peuvent la LIRE. Sans contact principal, la demande n'a pas de
     * destinataire : la règle est celle de `PropertyContactLeadPolicy::view` pour ce cas, `crm.view_all`
     * ou `crm.assign`, admin compris. Les admins d'abord ; si aucun ne la lit, les agents.
     *
     * ⚠️ Suppose {@see PrimaryPropertyContact::eagerLoads()} chargés.
     *
     * @return Collection<int,User>
     */
    public function leadRecipientsFor(Property $property): Collection
    {
        $primary = PrimaryPropertyContact::for($property);
        if ($primary !== null) {
            return collect([$primary]);
        }

        $agency = $property->agency_id !== null ? Agency::query()->find($property->agency_id) : null;
        if ($agency === null) {
            return collect();
        }

        $lit = static fn (User $u): bool => $u->canActAt(Capability::CrmViewAll, $agency) || $u->canActAt(Capability::CrmAssign, $agency);
        $admins = $this->adminsEtDelegues($agency->id)->filter($lit)->values();

        return $admins->isNotEmpty() ? $admins : $this->agentsEtDelegues($agency->id)->filter($lit)->values();
    }

    /** @return Collection<int,User> les admins actifs et joignables, délégués du rôle compris */
    private function adminsEtDelegues(?int $agencyId): Collection
    {
        return $this->agencyAdmins($agencyId)
            ->merge($this->delegues($agencyId, AgencyRoleBaseType::AgencyAdmin))
            ->unique('id')
            ->values();
    }

    /** @return Collection<int,User> les agents actifs et joignables, délégués du rôle compris */
    private function agentsEtDelegues(int $agencyId): Collection
    {
        return AgentProfile::query()
            ->where('agency_id', $agencyId)
            ->where('status', AgentProfileStatus::Active->value)
            ->with('user')
            ->get()
            ->pluck('user')
            ->merge($this->delegues($agencyId, AgencyRoleBaseType::Agent))
            ->filter(fn (?User $u) => PrimaryPropertyContact::joignable($u))
            ->unique('id')
            ->values();
    }

    /**
     * Les délégués EN VIGUEUR (`RoleDelegation::scopeEnVigueur`, comme `isStaffAt` ; TCK-2202) d'un rôle de l'agence.
     *
     * @return Collection<int,User>
     */
    private function delegues(?int $agencyId, AgencyRoleBaseType $role): Collection
    {
        if ($agencyId === null) {
            return collect();
        }

        return RoleDelegation::query()
            ->where('agency_id', $agencyId)
            ->where('role', $role->value)
            ->enVigueur()
            ->with('user')
            ->get()
            ->pluck('user')
            ->filter(fn (?User $u) => PrimaryPropertyContact::joignable($u))
            ->values();
    }

    /**
     * Les admins ACTIFS et joignables d'une agence — {@see AdminsDeLAgence::destinataires()}, la
     * définition unique (TCK-1318).
     *
     * @return Collection<int,User>
     */
    public function agencyAdmins(?int $agencyId): Collection
    {
        return AdminsDeLAgence::destinataires($agencyId);
    }

    /** 409 `lead.contact_unavailable` — avant tout `create`. */
    public function refuseUnavailable(): never
    {
        abort_code(409, 'lead.contact_unavailable');
    }

    /**
     * Une demande de contact (formulaire) sur un bien.
     *
     * @param  array<string,mixed>  $data  validé par `ContactLeadPublicRequest`
     */
    public function forProperty(Property $property, array $data, Request $request): PropertyContactLead
    {
        [$lead, $recipients] = DB::transaction(function () use ($property, $data, $request): array {
            $property = self::relireSousVerrou($property);
            $recipients = $this->leadRecipientsFor($property);
            if ($recipients->isEmpty()) {
                $this->refuseUnavailable();
            }

            return [PropertyContactLead::create($this->attributes($data, $request) + [
                'property_id' => $property->id,
                'agency_id' => $property->agency_id,
                'recipient_user_id' => PrimaryPropertyContact::for($property)?->id,
            ]), $recipients];
        });

        $this->dispatch($lead, $recipients);

        return $lead;
    }

    /**
     * Une demande de contact (formulaire) adressée à un agent (TCK-441).
     *
     * @param  array<string,mixed>  $data
     */
    public function forAgent(User $agent, ?int $agencyId, array $data, Request $request): PropertyContactLead
    {
        $lead = PropertyContactLead::create($this->attributes($data, $request) + [
            'property_id' => null,
            'agency_id' => $agencyId,
            'recipient_user_id' => $agent->id,
        ]);

        $this->dispatch($lead, collect([$agent]));

        return $lead;
    }

    /**
     * Un clic WhatsApp / Appeler : compté, sans identité, hors de la file « à traiter ».
     */
    public function recordClick(Property $property, ContactLeadChannel $channel, ?string $source, ?string $medium, Request $request): PropertyContactLead
    {
        return DB::transaction(function () use ($property, $channel, $source, $medium, $request): PropertyContactLead {
            $property = self::relireSousVerrou($property);

            return PropertyContactLead::create([
                'property_id' => $property->id,
                'agency_id' => $property->agency_id,
                'recipient_user_id' => PrimaryPropertyContact::for($property)?->id,
                'channel' => $channel,
                'source' => $source,
                'medium' => $medium,
                'locale' => app()->getLocale(),
                'ip' => $request->ip(),
                'user_agent' => mb_substr((string) $request->userAgent(), 0, 255), // P124.03 (TCK-1256) : en caractères, jamais au milieu d'un UTF-8
            ]);
        });
    }

    /**
     * TCK-3239 (ADR-0079, amendement du 2026-10-30, § 3) — le bien tel qu'il est au moment d'écrire, et non au début de la
     * requête : la reprise d'un mandat ({@see RadarMandateTakeBack}) change son espace et son titulaire, et ne réécrit que les
     * demandes déjà en base. Le verrou partagé attend une reprise en cours ; celle qui commence attend notre commit, et voit la
     * demande. À appeler dans une transaction.
     */
    private static function relireSousVerrou(Property $property): Property
    {
        return Property::withTrashed()->with(PrimaryPropertyContact::eagerLoads())->whereKey($property->getKey())->sharedLock()->firstOrFail();
    }

    public function markHandled(PropertyContactLead $lead, User $actor): PropertyContactLead
    {
        if ($lead->handled_at === null) {
            $lead->update(['handled_at' => now(), 'handled_by_id' => $actor->id]);
        }

        return $lead->refresh();
    }

    /**
     * TCK-2884 — « Annuler » après « Marquer traitée » : la demande revient à traiter.
     *
     * Seul le TRAITEMENT est défait (`handled_at`, `handled_by_id`) : ADR-0103, « répondre ne vaut pas
     * traiter » — la première réponse (`first_responded_*`) et les gestes de contact du journal
     * restent ; une demande convertie reste rattachée à sa fiche (`customer_id`). Une demande non
     * traitée : 422 `lead.not_handled`, sous le verrou de la ligne (deux annulations croisées n'en
     * journalisent qu'une). Le geste est journalisé (`event = lead_unhandled`), avec qui l'avait traitée.
     */
    public function unhandle(PropertyContactLead $lead, User $actor): PropertyContactLead
    {
        DB::transaction(function () use ($lead, $actor): void {
            $fresh = PropertyContactLead::query()->whereKey($lead->id)->lockForUpdate()->firstOrFail();
            abort_code_if($fresh->handled_at === null, 422, 'lead.not_handled');

            $handledBy = $fresh->handled_by_id;
            $fresh->update(['handled_at' => null, 'handled_by_id' => null]);

            activity()
                ->performedOn($fresh)
                ->causedBy($actor)
                ->withProperties(['handled_by_id' => $handledBy])
                ->event(self::UNHANDLED_EVENT)
                ->log(self::UNHANDLED_EVENT);
        });

        return $lead->refresh();
    }

    public function assign(PropertyContactLead $lead, User $assignee): PropertyContactLead
    {
        $lead->update(['recipient_user_id' => $assignee->id]);

        try {
            $this->notifyReceived($lead, $assignee);
        } catch (\Throwable $e) {
            // Un échec d'envoi ne défait pas l'attribution (TCK-771 : il se journalise).
            // P179.04 (TCK-1799) — « envoi » avant la file seulement : le rendu, la cloche, la mise
            // en file. L'échec du transport se journalise au worker ({@see \App\Notifications\CodedNotification::failed()}).
            $this->logFailure('lead notification failed', $lead, $e);
        }

        return $lead->refresh();
    }

    /**
     * La demande devient une fiche client de l'agence de la demande, à l'étape `lead`, et la
     * demande est marquée traitée. Une seconde conversion est refusée (409) : la fiche existe, et
     * le 409 la nomme (`customer.id`, P182.03).
     *
     * TCK-591 possède le dédoublonnage des fiches ; la création passe par `CustomerService`.
     * TCK-1343 (P125.02) — la conversion consulte `CustomerDuplicateDetector` comme la création à
     * la main : une fiche de l'agence au même téléphone ou au même e-mail rend 409
     * `customer.duplicate` avec `existing`, sauf `$allowDuplicate`. Même réserve que
     * `CustomerController::refuseDuplicate` : la sonde n'est jouée que pour le personnel de
     * l'agence (ou le super-admin), jamais pour un bailleur qui s'en servirait d'oracle.
     */
    public function convert(PropertyContactLead $lead, User $actor, bool $allowDuplicate = false): Customer
    {
        return DB::transaction(function () use ($lead, $actor, $allowDuplicate) {
            $fresh = PropertyContactLead::query()->whereKey($lead->id)->lockForUpdate()->firstOrFail();

            // P182.03 (TCK-1824) — le 409 garde son code et porte la fiche, sous la forme du 201 :
            // l'écran dont la première réponse s'est perdue la montre au lieu d'une erreur.
            if ($fresh->customer_id !== null) {
                throw (new ApiError(409, 'lead.already_converted'))->with(['customer' => ['id' => $fresh->customer_id]]);
            }

            // Vérification adverse (m2) — sans agence, `CustomerService::create` retombait sur
            // l'agence ACTIVE de l'acteur : la fiche naissait dans une agence que la demande ne
            // visait pas. La fiche naît dans l'agence DE LA DEMANDE, ou pas du tout.
            if ($fresh->agency_id === null) {
                abort_code(422, 'lead.without_agency');
            }
            // TCK-2582 — la règle de la route `convert`, tenue ici pour la visite qui naît d'une demande.
            // TCK-2980 — un prospect du pont (`whatsapp_inbound`) se convertit comme une demande du formulaire.
            abort_code_unless($fresh->channel?->estUneDemande() === true, 422, 'lead.not_convertible');

            // TCK-2054 (ADR-0073) — après la ligne de la demande, le verrou consultatif de la fiche :
            // deux demandes du même visiteur converties en même temps ne passent plus toutes deux
            // le détecteur.
            CustomerDuplicateDetector::lockCreation((int) $fresh->agency_id, $fresh->phone, $fresh->email);

            if (! $allowDuplicate) {
                $this->refuseDuplicate($fresh, $actor);
            }
            $enDouble = $this->bailleurCreeUnDoublon($fresh, $actor);

            [$first, $last] = self::splitName($fresh->name);

            $customer = $this->customers->create([
                'agency_id' => $fresh->agency_id,
                'first_name' => $first,
                'last_name' => $last,
                'email' => $fresh->email,
                'phone' => $fresh->phone,
                'pipeline_stage' => CustomerPipelineStage::Lead->value,
            ], $actor, $referent = $this->referentDeLaConversion($fresh, $actor));
            if ($enDouble) {
                DB::afterCommit(fn () => $this->signalerLeDoublon($fresh, $customer, $actor, $referent));
            }

            return $this->linkLead($fresh, $customer, $actor);
        });
    }

    /**
     * P370.02 (TCK-4070) — qui suit la fiche née d'une demande : son destinataire s'il est du personnel, sinon le membre qui
     * la convertit. P385.01 (TCK-4085) — convertie par le bailleur : le référent de son mandat, sinon l'agent principal du bien.
     */
    private function referentDeLaConversion(PropertyContactLead $lead, User $actor): ?User
    {
        $personnel = fn (?User $u): bool => PersonnelDeLAgence::estPersonnel($u, $lead->agency_id);
        $membre = collect([$lead->recipient, $actor])->first($personnel);
        if ($membre !== null || $actor->agitEnConsole()) {
            return $membre;
        }

        $mandat = OwnerProfile::query()->where('user_id', $actor->id)->where('agency_id', $lead->agency_id)->first();
        $referent = $mandat?->referent_agent_id !== null ? User::query()->find($mandat->referent_agent_id) : null;
        $bien = Property::query()->with(PrimaryPropertyContact::eagerLoads())->find($lead->property_id);

        return $personnel($referent) ? $referent : ($bien !== null ? PrimaryPropertyContact::collaborateurPrincipal($bien)?->user : null);
    }

    /**
     * P385.02 (TCK-4085) — le détecteur se tait pour le bailleur, qui en ferait un oracle ({@see self::refuseDuplicate()}) :
     * son double naissait sans que personne le sache. L'agence l'apprend, lui non.
     */
    private function bailleurCreeUnDoublon(PropertyContactLead $lead, User $actor): bool
    {
        return ! $actor->agitEnConsole()
            && ! app(MembershipCapabilityResolver::class)->isStaffAt($actor, (int) $lead->agency_id)
            && app(CustomerDuplicateDetector::class)->find($lead->agency_id, $lead->phone, $lead->email, $actor) !== [];
    }

    private function signalerLeDoublon(PropertyContactLead $lead, Customer $customer, User $bailleur, ?User $referent): void
    {
        foreach ($referent !== null ? [$referent] : AdminsDeLAgence::destinataires($lead->agency_id) as $membre) {
            try {
                $this->notifications->send($membre, NotificationCode::LeadConvertedTwice, [
                    'customer' => trim($customer->first_name.' '.$customer->last_name) ?: (string) $customer->phone,
                    'owner' => $bailleur->full_name,
                ], NotificationTarget::of('customer', $customer->id));
            } catch (\Throwable $e) {
                $this->logFailure('duplicate notification failed', $lead, $e);
            }
        }
    }

    /**
     * TCK-2582 (ADR-0101) — le rattachement : la demande rejoint une fiche EXISTANTE de son agence
     * (le doublon que l'agent a choisi), avec les mêmes écritures qu'une conversion — note
     * `lead_message`, origine, bien, critères vides déduits du bien. Mêmes refus : déjà rattachée
     * (409 `lead.already_converted`, qui nomme la fiche), sans agence (422 `lead.without_agency`).
     * La fiche d'une autre agence est refusée en amont (`ClientDeLAgence`) ; elle l'est encore ici.
     */
    public function attach(PropertyContactLead $lead, Customer $customer, User $actor): Customer
    {
        return DB::transaction(function () use ($lead, $customer, $actor) {
            $fresh = PropertyContactLead::query()->whereKey($lead->id)->lockForUpdate()->firstOrFail();

            if ($fresh->customer_id !== null) {
                throw (new ApiError(409, 'lead.already_converted'))->with(['customer' => ['id' => $fresh->customer_id]]);
            }
            if ($fresh->agency_id === null) {
                abort_code(422, 'lead.without_agency');
            }
            // Un clic WhatsApp / Appeler n'a ni identité ni message : il ne devient l'origine de rien.
            // TCK-2980 — un prospect du pont (`whatsapp_inbound`) se convertit comme une demande du formulaire.
            abort_code_unless($fresh->channel?->estUneDemande() === true, 422, 'lead.not_convertible');

            $target = Customer::query()->whereKey($customer->id)->lockForUpdate()->firstOrFail();
            // La fiche de l'agence de la demande, et une fiche que l'acteur LIT (`CustomerPolicy::view`) :
            // un agent sans `crm.view_all` n'écrit pas dans la fiche d'un collègue qu'il ne voit pas. Les
            // deux routes passent ici (`convert {customer_id}`, `property-visits {contact_lead_id, customer_id}`).
            abort_if((int) $target->agency_id !== (int) $fresh->agency_id || ! $actor->can('view', $target), 403);

            return $this->linkLead($fresh, $target, $actor);
        });
    }

    /**
     * TCK-2582 — ce que la demande apporte à la fiche, sous le verrou de la demande, à l'instant où
     * `customer_id` passe de `null` à la fiche (d'où une seule note par demande, même rejouée) :
     *
     *   · l'origine — la demande et son bien — si la fiche n'en a pas encore : la première demande
     *     reste l'origine, une demande rattachée plus tard ne la réécrit pas ;
     *   · `source`/`medium` dans `metadata.origin` (la fiche n'a pas de colonnes d'attribution), sans
     *     écraser une origine déjà notée ;
     *   · les critères de recherche VIDES déduits du bien ({@see self::criteriaFromProperty()}) ;
     *   · une note épinglée `lead_message` : le message tel quel, datée de la demande ;
     *   · la demande liée à la fiche et marquée traitée.
     */
    private function linkLead(PropertyContactLead $lead, Customer $customer, User $actor): Customer
    {
        $property = $lead->property_id !== null
            ? Property::query()->with('address')->find($lead->property_id)
            : null;

        if ($customer->source_contact_lead_id === null) {
            $customer->forceFill(['source_contact_lead_id' => $lead->id]);
        }
        if ($customer->interested_property_id === null && $property !== null) {
            $customer->forceFill(['interested_property_id' => $property->id]);
        }

        $metadata = $customer->metadata ?? [];
        if (! isset($metadata['origin']) && ($lead->source !== null || $lead->medium !== null)) {
            $metadata['origin'] = ['source' => $lead->source, 'medium' => $lead->medium];
            $customer->metadata = $metadata;
        }

        // TCK-2761 — la recherche est « déduite du bien de sa demande » quand elle en vient TOUTE : la
        // fiche n'avait aucun critère, ou n'avait que des critères déjà déduits. Le marqueur est posé
        // dans la même écriture (le `saving` de `Customer` efface sinon le marqueur sur tout critère changé).
        $toutDeduit = $customer->seeking_deduced_at !== null || collect(Customer::CRITERES_DE_RECHERCHE)
            ->every(fn (string $f) => $customer->{$f} === null || $customer->{$f} === []);
        $deduits = 0;
        foreach ($property !== null ? self::criteriaFromProperty($property) : [] as $field => $value) {
            $current = $customer->{$field};
            if ($current === null || $current === []) {
                $customer->{$field} = $value;
                $deduits++;
            }
        }
        if ($deduits > 0 && $toutDeduit) {
            $customer->marquerLaRechercheDeduite();
        }

        if ($customer->isDirty()) {
            $customer->save();
        }

        $message = trim((string) $lead->message);
        if ($message !== '') {
            $note = new CustomerNote([
                'customer_id' => $customer->id,
                'author_id' => $actor->id,
                'kind' => CustomerNoteKind::LeadMessage,
                'body' => $message,
                'pinned' => true,
                // TCK-2878 — la note nomme sa demande : le fil sert le bien demandé.
                'contact_lead_id' => $lead->id,
            ]);
            // Datée de la demande : le fil la range au jour où la personne a écrit.
            $note->created_at = $lead->created_at ?? now();
            $note->save();
        }

        $lead->update([
            'customer_id' => $customer->id,
            'handled_at' => $lead->handled_at ?? now(),
            'handled_by_id' => $lead->handled_by_id ?? $actor->id,
        ]);

        return $customer->refresh();
    }

    /**
     * TCK-2582 — les critères qu'un bien dit de qui le demande : le contrat, le type, le quartier,
     * et un budget plafond au prix × 1,2. Le budget n'est déduit que d'un prix de vente ou d'un
     * loyer mensuel : un prix à la nuit ou à la semaine ne dit rien d'un budget mensuel.
     *
     * @return array<string, mixed>
     */
    public static function criteriaFromProperty(Property $property): array
    {
        $criteria = [];

        if ($property->contract_type !== null) {
            $criteria['seeking_contract_type'] = $property->contract_type->value;
        }
        if ($property->type !== null) {
            $criteria['seeking_property_types'] = [$property->type->value];
        }

        $neighborhood = trim((string) $property->address?->neighborhood);
        if ($neighborhood !== '') {
            $criteria['seeking_neighborhoods'] = [$neighborhood];
        }

        $price = (float) $property->price;
        $budgetDeductible = $property->contract_type !== ContractType::Rent
            || $property->rent_period === null
            || $property->rent_period === RentPeriod::Monthly;
        if ($price > 0 && $budgetDeductible) {
            // En entiers : 85 000 × 1,2 ne tombe pas juste en virgule flottante.
            $criteria['budget_max'] = (string) intdiv((int) round($price * 100) * 12, 1000);
        }

        return $criteria;
    }

    private function refuseDuplicate(PropertyContactLead $lead, User $actor): void
    {
        if (! $actor->agitEnConsole()
            && ! app(MembershipCapabilityResolver::class)->isStaffAt($actor, (int) $lead->agency_id)) {
            return;
        }

        // TCK-2590 (décision 8 du porteur, troisième porte) — la conversion d'une demande, ou d'une visite
        // qui crée sa fiche, suit la règle de `POST /customers` : un signalement masqué puise dans le
        // seau de la sonde, et le budget épuisé rend 429 générique — la transaction de `convert` défait
        // tout, aucune fiche n'est créée.
        $existing = CustomerDuplicateDetector::budgeterLesSignalementsMasques(
            app(CustomerDuplicateDetector::class)->find($lead->agency_id, $lead->phone, $lead->email, $actor),
            $actor,
            $lead->phone,
            $lead->email,
        );
        if ($existing !== []) {
            throw (new ApiError(409, 'customer.duplicate'))->with(['existing' => $existing]);
        }
    }

    /**
     * « Awa Diop Ndiaye » → [« Awa », « Diop Ndiaye »]. Un seul mot : il fait le prénom, et le nom
     * reste vide plutôt qu'inventé. `customers.last_name` est NOT NULL : une chaîne vide.
     *
     * @return array{0: string, 1: string}
     */
    public static function splitName(?string $name): array
    {
        $parts = preg_split('/\s+/u', trim((string) $name), 2) ?: [];

        return [$parts[0] ?? '', $parts[1] ?? ''];
    }

    /**
     * @param  array<string,mixed>  $data
     * @return array<string,mixed>
     */
    private function attributes(array $data, Request $request): array
    {
        return [
            'channel' => ContactLeadChannel::Form,
            'name' => $data['name'],
            'email' => $data['email'] ?? null,
            'phone' => $data['phone'] ?? null,
            'message' => $data['message'],
            'source' => $data['source'] ?? null,
            'medium' => $data['medium'] ?? null,
            'locale' => app()->getLocale(),
            'ip' => $request->ip(),
            'user_agent' => mb_substr((string) $request->userAgent(), 0, 255), // P124.03 (TCK-1256) : en caractères, jamais au milieu d'un UTF-8
        ];
    }

    /**
     * Prévient les destinataires, puis accuse réception au visiteur — par e-mail seulement, et
     * seulement s'il en a donné un (contrainte 4). Un échec d'envoi ne casse jamais la requête :
     * la piste est écrite, elle se relit dans la boîte.
     *
     * TCK-588 (ADR-0032) — deux codes, `lead.received` et `lead.acknowledged`, rendus dans la langue
     * de chaque destinataire.
     *
     * @param  Collection<int,User>  $recipients
     */
    private function dispatch(PropertyContactLead $lead, Collection $recipients): void
    {
        $lead->loadMissing(['property', 'agency', 'recipient']);

        foreach ($recipients as $recipient) {
            try {
                $this->notifyReceived($lead, $recipient);
            } catch (\Throwable $e) {
                // Non bloquant — même règle que les notifications de visite : ce `catch` ne voit
                // que l'avant-file ({@see \App\Notifications\CodedNotification::failed()} pour le transport).
                $this->logFailure('lead notification failed', $lead, $e);
            }
        }

        try {
            $contact = ContactSansCompte::fromLead($lead);
            if ($contact->hasEmail()) {
                // L'accusé ne recopie rien de ce que le visiteur a saisi : il nomme le bien, sinon
                // l'agent ou l'agence à qui la demande est allée — des textes de l'agence.
                $this->notifications->send($contact, NotificationCode::LeadAcknowledged, [
                    'about' => $lead->property?->title ?: ($lead->recipient?->full_name ?: $lead->agency?->name),
                ]);
            }
        } catch (\Throwable $e) {
            $this->logFailure('lead acknowledgement failed', $lead, $e);
        }
    }

    /**
     * TCK-771 (P14.09) — un envoi qui échoue ne casse pas la requête, mais se journalise : sous la
     * forme sûre d'ADR-0044, jamais le message (un refus SMTP y recopie l'adresse).
     */
    private function logFailure(string $what, PropertyContactLead $lead, \Throwable $e): void
    {
        Log::warning('[ContactLeadService] '.$what, ['lead_id' => $lead->id] + SafeExceptionContext::of($e));
    }

    /**
     * De quoi RÉPONDRE : le message entier et le moyen de joindre — téléphone d'abord, e-mail à
     * défaut. L'extrait de 80 caractères sans téléphone disait seulement qu'on avait été contacté.
     */
    private function notifyReceived(PropertyContactLead $lead, User $recipient): void
    {
        $this->notifications->send($recipient, NotificationCode::LeadReceived, [
            'name' => $lead->name,
            'contact' => implode(' · ', array_filter([$lead->phone, $lead->email])) ?: null,
            'message' => $lead->message,
        ], NotificationTarget::of('lead', $lead->id));
    }
}
