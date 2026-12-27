<?php

namespace Tests\Feature\Authorization;

use App\Http\Requests\Api\BulkAssignPropertyVisitsRequest;
use App\Http\Requests\Api\SetPrimaryContactCustomerRequest;
use App\Http\Requests\Api\ShowExportRequest;
use App\Http\Requests\Api\SuspendTeamMemberRequest;
use App\Http\Resources\AgencyResource;
use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\AgencyRoleCapability;
use App\Models\Booking;
use App\Models\CommissionEntry;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\ConversationStatus;
use App\Models\Enums\ConversationType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Payout;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyContactLead;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Policies\ActivityLogPolicy;
use App\Policies\AgencyIndicatorPolicy;
use App\Policies\AgencyPolicy;
use App\Policies\AgencyRolePolicy;
use App\Policies\AgentProfilePolicy;
use App\Policies\BankStatementPolicy;
use App\Policies\BookingPolicy;
use App\Policies\CommissionEntryPolicy;
use App\Policies\CreditLotPolicy;
use App\Policies\CustomerPolicy;
use App\Policies\InvitationPolicy;
use App\Policies\InvoicePolicy;
use App\Policies\LeasePolicy;
use App\Policies\MaintenanceRequestPolicy;
use App\Policies\OwnerProfilePolicy;
use App\Policies\OwnerStatementPolicy;
use App\Policies\PayoutPolicy;
use App\Policies\Profiles\ServiceProviderProfilePolicy;
use App\Policies\PropertyBoostPolicy;
use App\Policies\PropertyContactLeadPolicy;
use App\Policies\PropertyModerationPolicy;
use App\Policies\PropertyPolicy;
use App\Policies\RoleDelegationPolicy;
use App\Policies\TaskPolicy;
use App\Services\Booking\BookingMoneyAccess;
use App\Services\Lease\GestesDuBail;
use App\Services\Lease\LandlordSignatory;
use App\Services\Membership\AgencyRoleCapabilityCache;
use App\Services\Membership\CapabilityEffects;
use App\Services\Membership\CapabilityEnforcementInventory;
use App\Services\Messaging\Copilote\GardeDuCopilote;
use App\Services\Model\LeaseService;
use App\Services\Owners\OwnerDirectory;
use App\Services\Visit\GestesDeLaVisite;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P291.08 (TCK-3445, ADR-0003 amendé le 2026-12-24) — `CapabilityEffects`, que l'éditeur de rôles
 * affiche, comparé à ce que jugent réellement les policies.
 *
 * Pour chaque type de rôle, UN membre qui n'a que ce profil. On lui ajoute la capacité, à
 * toutes les autres puis à aucune : elle AGIT si l'une de ses sondes change de verdict. Les sondes d'une
 * capacité sont ses lecteurs (`scripts/check-capability-readers.mjs`), jouées sur les objets d'un
 * tiers et sur ceux du membre lui-même — un bailleur n'écrit que sur les siens.
 *
 * TCK-3717 (P311.08) — la sonde joue le GESTE que le nom de la capacité désigne, lecture ou écriture. Ouvrir une autre
 * page (la liste de l'équipe, pour `team.suspend`) ou entrer dans un lot qui n'écrit rien (`bulkUpdate`, pour
 * `properties.update_any`) n'est pas un effet : ces lecteurs-là n'ont pas de sonde.
 *
 * ⚠ Une sonde qu'on oublie peut faire dire « sans effet » à tort : le geste qui lit une capacité
 * depuis un nouveau site ajoute sa sonde ici.
 */
class CapabilityEffectsTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    protected function setUp(): void
    {
        parent::setUp();

        Mail::fake();
        Notification::fake();
        $this->agency = Agency::factory()->create();
    }

    /** @return array<string, array{AgencyRoleBaseType}> */
    public static function types(): array
    {
        return array_column(array_map(
            static fn (AgencyRoleBaseType $t): array => [$t->value, [$t]],
            AgencyRoleBaseType::cases(),
        ), 1, 0);
    }

    #[DataProvider('types')]
    public function test_le_catalogue_dit_ce_que_jugent_les_policies(AgencyRoleBaseType $type): void
    {
        [$membre, $role] = $this->membre($type);
        $scenes = [$this->scene(User::factory()->withOwnerProfile($this->agency)->create(), $membre), $this->scene($membre, $membre)];

        $agissent = [];
        foreach ($this->sondes() as $capacite => $sondes) {
            $cas = Capability::from($capacite);
            $autres = array_filter(Capability::cases(), static fn (Capability $c): bool => $c !== $cas);
            // « Toutes sauf elle » ne suffit pas : deux capacités qui ouvrent le même geste s'y masquent.
            $ajoute = fn (array $base): bool => $this->verdicts($membre, $role, [...$base, $cas], $sondes, $scenes)
                !== $this->verdicts($membre, $role, $base, $sondes, $scenes);
            if ($ajoute($autres) || $ajoute([])) {
                $agissent[] = $capacite;
            }
        }

        $attendu = array_column(array_filter(
            CapabilityEffects::catalogue(),
            static fn (array $ligne): bool => in_array($type->value, $ligne['effective_for'], true),
        ), 'capability');
        $this->assertEqualsCanonicalizing($attendu, $agissent);
    }

    /** TCK-3717 (P311.08) — les cinq cas tranchés par le porteur pour un bailleur. */
    public function test_pour_un_bailleur_seul_le_geste_que_la_capacite_nomme_compte(): void
    {
        $agissent = array_column(array_filter(
            CapabilityEffects::catalogue(),
            static fn (array $ligne): bool => in_array('owner', $ligne['effective_for'], true),
        ), 'capability');

        $this->assertEqualsCanonicalizing(
            ['leases.rent_review_force', 'crm.assign', 'invoices.create'],
            array_values(array_intersect($agissent, ['team.suspend', 'properties.update_any', 'leases.rent_review_force', 'crm.assign', 'invoices.create'])),
        );
    }

    /** Une capacité jugée quelque part a sa sonde : sans elle, le test ci-dessus la dirait sans effet. */
    public function test_chaque_capacite_jugee_a_une_sonde(): void
    {
        $jugees = array_filter(Capability::cases(), CapabilityEnforcementInventory::isEnforced(...));

        $this->assertEqualsCanonicalizing(
            array_column(array_values($jugees), 'value'),
            array_keys($this->sondes()),
        );
    }

    /** @return array<string, array{string, list<string>}> */
    public static function prerequis(): array
    {
        return [
            'payouts.approve' => ['payouts.approve', ['payouts.create']],
            'leases.rent_review_force' => ['leases.rent_review_force', ['leases.rent_review']],
        ];
    }

    /** @param  list<string>  $requises */
    #[DataProvider('prerequis')]
    public function test_un_prerequis_annonce_est_exige_par_le_geste(string $capacite, array $requises): void
    {
        $gestes = [
            'payouts.approve' => fn (User $u, object $o) => app(PayoutPolicy::class)->approve($u, $o->reversement),
            'leases.rent_review_force' => fn (User $u, object $o) => $this->sondes()['leases.rent_review_force'][0]($u, $o),
        ];
        [$membre, $role] = $this->membre(AgencyRoleBaseType::AgencyAdmin);
        $scene = $this->scene(User::factory()->withOwnerProfile($this->agency)->create(), $membre);

        $this->donner($role, [Capability::from($capacite)]);
        $this->assertFalse($gestes[$capacite]($membre, $scene));
        $this->donner($role, [Capability::from($capacite), ...array_map(Capability::from(...), $requises)]);
        $this->assertTrue($gestes[$capacite]($membre, $scene));

        $annonces = array_column(CapabilityEffects::catalogue(), 'requires', 'capability');
        $this->assertSame($requises, $annonces[$capacite]);
    }

    public function test_aucun_prerequis_n_est_annonce_sans_son_epreuve(): void
    {
        $annonces = array_filter(array_column(CapabilityEffects::catalogue(), 'requires', 'capability'));

        $this->assertEqualsCanonicalizing(array_keys(self::prerequis()), array_keys($annonces));
    }

    /** `GET /api/capabilities` sert ce relevé, une ligne par capacité, en codes. */
    public function test_le_catalogue_servi_porte_les_effets(): void
    {
        $effets = $this->actingAsApi($this->agencyAdmin($this->agency))->getJson('/api/capabilities')->assertOk()->json('data.effects');

        $this->assertSame(CapabilityEffects::catalogue(), $effets);
        $this->assertSame(
            array_map(static fn (Capability $c): string => $c->value, Capability::cases()),
            array_column($effets, 'capability'),
        );
    }

    /**
     * @param  array<int, Capability>  $capacites
     * @param  array<int, Closure(User, object): bool>  $sondes
     * @param  array<int, object>  $scenes
     * @return array<int, int>
     */
    private function verdicts(User $membre, AgencyRole $role, array $capacites, array $sondes, array $scenes): array
    {
        $this->donner($role, $capacites);
        $rendus = [];
        foreach ($sondes as $sonde) {
            foreach ($scenes as $scene) {
                $rendus[] = (int) $sonde($membre, $scene);
            }
        }

        return $rendus;
    }

    /** @param  array<int, Capability>  $capacites */
    private function donner(AgencyRole $role, array $capacites): void
    {
        AgencyRoleCapability::query()->where('agency_role_id', $role->id)->delete();
        AgencyRoleCapability::query()->insert(array_map(
            static fn (Capability $c): array => ['agency_role_id' => $role->id, 'capability' => $c->value],
            array_values($capacites),
        ));
        app(AgencyRoleCapabilityCache::class)->forget($role->id);
    }

    /** @return array{User, AgencyRole} un membre qui n'a que ce type de profil, ouvert dans l'agence */
    private function membre(AgencyRoleBaseType $type): array
    {
        $role = AgencyRole::factory()->ofType($type)->create(['agency_id' => $this->agency->id]);
        $membre = User::factory()->create();
        $porteur = ['agency_id' => $this->agency->id, 'agency_role_id' => $role->id];

        if ($type === AgencyRoleBaseType::ServiceProvider) {
            $profil = ServiceProviderProfile::factory()->create(['user_id' => $membre->id]);
            ServiceProviderAgencyCollaboration::query()->create([
                ...$porteur,
                'service_provider_profile_id' => $profil->id,
                'status' => CollaborationStatus::Active,
                'started_at' => now(),
            ]);
        } else {
            $profil = $type->profileClass()::factory()->create([...$porteur, 'user_id' => $membre->id]);
        }
        request()->attributes->set('active_profile', $profil);

        return [$membre->fresh(), $role];
    }

    /** Les objets de l'agence, du bailleur donné ; ceux du membre quand il est ce bailleur. */
    private function scene(User $bailleur, User $membre): object
    {
        $agence = ['agency_id' => $this->agency->id];
        $aLui = $bailleur->is($membre);
        $bien = Property::factory()->create([...$agence, 'user_id' => $bailleur->id]);
        $client = Customer::factory()->create([...$agence, 'added_by_id' => $aLui ? $membre->id : $this->agencyAgent($this->agency)->id]);
        $bail = Lease::factory()->create([
            ...$agence,
            'property_id' => $bien->id,
            'landlord_id' => $bailleur->id,
            'tenant_id' => $client->id,
            'status' => LeaseStatus::Active,
            'rent_review_max_pct' => null,
        ]);
        $fil = Conversation::query()->create([
            'type' => ConversationType::Group->value,
            'status' => ConversationStatus::Active->value,
            'created_by' => $membre->id,
            'property_id' => $bien->id,
            'lease_id' => $bail->id,
        ]);
        $fil->participants()->attach($membre->id, ['joined_at' => now()]);
        $collegue = $this->agencyAgent($this->agency);
        $tiers = User::factory()->withOwnerProfile($this->agency)->create();

        return (object) [
            'agence' => $this->agency,
            'bien' => $bien,
            'client' => $client,
            'bail' => $bail,
            'fil' => $fil,
            'reservation' => Booking::factory()->create([...$agence, 'property_id' => $bien->id, 'customer_id' => $client->id, 'created_by_id' => $collegue->id]),
            'facture' => Invoice::factory()->create([...$agence, 'customer_id' => $client->id, 'issued_by_id' => $aLui ? $membre->id : $collegue->id]),
            'reversement' => Payout::factory()->create([...$agence, 'landlord_id' => $bailleur->id]),
            'commission' => CommissionEntry::factory()->create([...$agence, 'lease_id' => $bail->id, 'beneficiary_id' => $collegue->id]),
            'intervention' => MaintenanceRequest::factory()->create(['property_id' => $bien->id, 'requester_id' => $collegue->id]),
            'interventionFinie' => MaintenanceRequest::factory()->create(['property_id' => $bien->id, 'requester_id' => $collegue->id, 'status' => MaintenanceStatus::Completed]),
            'visite' => PropertyVisit::factory()->create(['property_id' => $bien->id, 'customer_id' => $client->id]),
            'contact' => PropertyContactLead::factory()->create(['property_id' => $bien->id]),
            'proprietaire' => OwnerProfile::query()->where('user_id', $tiers->id)->firstOrFail(),
            'titulaire' => $tiers,
            'agent' => AgentProfile::query()->where('user_id', $collegue->id)->firstOrFail(),
            'role' => AgencyRole::factory()->create($agence),
        ];
    }

    private function requete(FormRequest $requete, User $membre, string $parametre = '', mixed $objet = null): bool
    {
        $requete->setUserResolver(static fn (): User => $membre);
        $requete->setRouteResolver(static fn (): object => new class($parametre, $objet)
        {
            public function __construct(private readonly string $nom, private readonly mixed $objet) {}

            public function parameter(string $nom, mixed $defaut = null): mixed
            {
                return $nom === $this->nom ? $this->objet : $defaut;
            }
        });

        return $requete->authorize();
    }

    private function exporte(User $membre, string $entite): bool
    {
        try {
            return ! ShowExportRequest::judge($membre, $entite);
        } catch (HttpExceptionInterface) {
            return false;
        }
    }

    /**
     * Capacité → ses lecteurs.
     *
     * @return array<string, array<int, Closure(User, object): bool>>
     */
    private function sondes(): array
    {
        $agence = app(AgencyPolicy::class);
        $roles = app(AgencyRolePolicy::class);
        $bien = app(PropertyPolicy::class);
        $moderation = app(PropertyModerationPolicy::class);
        $reservation = app(BookingPolicy::class);
        $bail = app(LeasePolicy::class);
        $facture = app(InvoicePolicy::class);
        $reversement = app(PayoutPolicy::class);
        $commission = app(CommissionEntryPolicy::class);
        $client = app(CustomerPolicy::class);
        $contact = app(PropertyContactLeadPolicy::class);
        $intervention = app(MaintenanceRequestPolicy::class);
        $exporte = $this->exporte(...);
        $seuil = function (User $u, object $o): bool {
            $requete = Request::create('/');
            $requete->setUserResolver(static fn (): User => $u);

            return array_key_exists('payout_approval_threshold', (new AgencyResource($o->agence))->toArray($requete));
        };

        return [
            'agency.update' => [
                fn (User $u, object $o) => $agence->configure($u, $o->agence),
                fn (User $u, object $o) => app(AgencyIndicatorPolicy::class)->create($u, $o->agence),
            ],
            'agency.update_kyc' => [fn (User $u, object $o) => $agence->updateKyc($u, $o->agence)],
            'agency.update_billing' => [fn (User $u, object $o) => $agence->viewPlatformPayouts($u, $o->agence)],
            'team.invite' => [
                fn (User $u, object $o) => app(InvitationPolicy::class)->invitesAt($u, $o->agence->id),
                fn (User $u, object $o) => app(OwnerProfilePolicy::class)->invite($u, $o->agence),
                fn (User $u, object $o) => app(AgentProfilePolicy::class)->invite($u, $o->agence),
            ],
            'team.assign_role' => [
                fn (User $u, object $o) => $agence->changeMemberRole($u, $o->agence),
                fn (User $u, object $o) => $roles->viewAny($u, $o->agence),
                fn (User $u, object $o) => app(AgentProfilePolicy::class)->setCommissionRate($u, $o->agent),
            ],
            'team.remove' => [
                fn (User $u, object $o) => $agence->removeMember($u, $o->agence),
                fn (User $u, object $o) => app(AgentProfilePolicy::class)->delete($u, $o->agent),
            ],
            'team.suspend' => [
                fn (User $u, object $o) => app(AgentProfilePolicy::class)->suspend($u, $o->agent),
                fn (User $u, object $o) => $this->requete(new SuspendTeamMemberRequest, $u, 'agency', $o->agence),
            ],
            'team.delegate_role' => [fn (User $u, object $o) => app(RoleDelegationPolicy::class)->create($u, $o->agence)],
            'properties.create' => [
                fn (User $u) => $bien->create($u),
                fn (User $u) => $bien->createsProposal($u),
            ],
            'properties.update_any' => [
                fn (User $u, object $o) => $bien->update($u, $o->bien),
            ],
            'properties.update_own' => [
                fn (User $u, object $o) => $bien->update($u, $o->bien),
                fn (User $u) => $bien->bulkUpdate($u),
            ],
            'properties.delete' => [fn (User $u, object $o) => $bien->delete($u, $o->bien)],
            'properties.publish' => [
                fn (User $u, object $o) => $bien->publish($u, $o->bien),
                fn (User $u) => $bien->bulkPublish($u),
                fn (User $u, object $o) => $moderation->reject($u, $o->bien),
            ],
            'bookings.validate' => [
                fn (User $u, object $o) => $reservation->validate($u, $o->reservation),
                fn (User $u, object $o) => $reservation->proposeCounterOffer($u, $o->reservation),
            ],
            'bookings.cancel' => [
                fn (User $u, object $o) => $reservation->cancel($u, $o->reservation),
                fn (User $u, object $o) => $reservation->expire($u, $o->reservation),
            ],
            'bookings.refund' => [fn (User $u, object $o) => BookingMoneyAccess::canRefund($u, $o->reservation)],
            'leases.create' => [
                fn (User $u) => $bail->create($u),
                fn (User $u, object $o) => $bail->createOn($u, $o->bien),
                fn (User $u, object $o) => LeaseService::maySetCommissionTerms($u, $o->agence->id),
            ],
            'leases.sign' => [fn (User $u, object $o) => LandlordSignatory::allows($u, $o->bail)],
            'leases.terminate' => [
                fn (User $u, object $o) => $bail->requestEarlyTermination($u, $o->bail),
                fn (User $u, object $o) => $bail->confirmEarlyTermination($u, $o->bail),
            ],
            'leases.renew' => [fn (User $u, object $o) => $bail->renew($u, $o->bail)],
            'leases.refund_deposit' => [fn (User $u, object $o) => $bail->refundDeposit($u, $o->bail)],
            'leases.rent_review' => [fn (User $u, object $o) => $bail->reviewRent($u, $o->bail)],
            // Forcer se juge APRÈS réviser (`RentReviewService`) : la sonde joint les deux.
            'leases.rent_review_force' => [
                fn (User $u, object $o) => $bail->reviewRent($u, $o->bail) && app(GestesDuBail::class)->peutPasserOutreAuPlafond($u, $o->bail),
            ],
            'payments.record' => [
                fn (User $u, object $o) => $bail->recordPayment($u, $o->bail),
                fn (User $u, object $o) => $facture->markPaid($u, $o->facture),
                fn (User $u, object $o) => BookingMoneyAccess::canRecordAsCollector($u, $o->reservation),
            ],
            'payments.refund' => [fn (User $u, object $o) => $bail->refundDuplicate($u, $o->bail)],
            'payments.export' => [
                fn (User $u) => $exporte($u, 'payments'),
                fn (User $u) => $exporte($u, 'payment_history'),
            ],
            'payments.reconcile' => [fn (User $u, object $o) => app(BankStatementPolicy::class)->viewAny($u, $o->agence)],
            'invoices.create' => [fn (User $u) => $facture->create($u)],
            'invoices.write_off' => [fn (User $u, object $o) => $facture->cancel($u, $o->facture)],
            'invoices.send' => [fn (User $u, object $o) => $facture->send($u, $o->facture)],
            'payouts.create' => [
                $seuil,
                fn (User $u) => $reversement->create($u),
                fn (User $u, object $o) => $reversement->update($u, $o->reversement),
                fn (User $u, object $o) => app(OwnerStatementPolicy::class)->view($u, $o->titulaire, $o->agence),
                fn (User $u) => OwnerDirectory::readsMoney($u),
            ],
            'payouts.approve' => [
                $seuil,
                fn (User $u, object $o) => $reversement->approve($u, $o->reversement),
                fn (User $u, object $o) => $agence->updatePayoutThreshold($u, $o->agence),
                fn (User $u, object $o) => $commission->markPaid($u, $o->commission),
                fn (User $u, object $o) => $commission->settle($u, $o->titulaire->id),
            ],
            'owners.update' => [fn (User $u, object $o) => app(OwnerProfilePolicy::class)->update($u, $o->proprietaire)],
            'crm.view_all' => [
                fn (User $u, object $o) => $client->view($u, $o->client),
                fn (User $u) => $client->viewAgencyPipeline($u),
                fn (User $u, object $o) => $client->delete($u, $o->client),
                fn (User $u, object $o) => $contact->view($u, $o->contact),
                fn (User $u) => $contact->viewResponseStats($u),
                fn (User $u) => TaskPolicy::teamAgencyOf($u) !== null,
            ],
            'crm.export' => [fn (User $u) => $exporte($u, 'customers')],
            'crm.assign' => [
                fn (User $u, object $o) => $contact->assign($u, $o->contact),
                fn (User $u, object $o) => $this->requete(new SetPrimaryContactCustomerRequest, $u, 'customer', $o->client),
                fn (User $u) => $this->requete(new BulkAssignPropertyVisitsRequest, $u),
                fn (User $u, object $o) => $u->can('update', $o->visite) && GestesDeLaVisite::attribue($u, $o->visite),
            ],
            'maintenance.assign' => [
                fn (User $u, object $o) => $intervention->remindOwner($u, $o->intervention),
                fn (User $u, object $o) => $intervention->actAsPrincipal($u, $o->intervention),
                fn (User $u, object $o) => app(ServiceProviderProfilePolicy::class)->viewAny($u, $o->agence),
            ],
            'maintenance.close' => [
                fn (User $u, object $o) => $intervention->transitionTo($u, $o->interventionFinie, MaintenanceStatus::Closed),
            ],
            'messaging.copilot' => [fn (User $u, object $o) => app(GardeDuCopilote::class)->autorise($u, $o->fil)],
            'reports.view_agency' => [
                fn (User $u, object $o) => $agence->viewReports($u, $o->agence),
                fn (User $u) => app(ActivityLogPolicy::class)->viewAny($u),
                fn (User $u, object $o) => $commission->view($u, $o->commission),
            ],
            'reports.export' => [
                fn (User $u) => $exporte($u, 'leases'),
                fn (User $u) => $exporte($u, 'properties'),
                fn (User $u) => $exporte($u, 'payouts'),
            ],
            'roles.create_custom' => [fn (User $u, object $o) => $roles->create($u, $o->agence)],
            'roles.edit_custom' => [fn (User $u, object $o) => $roles->update($u, $o->role)],
            'roles.delete_custom' => [fn (User $u, object $o) => $roles->delete($u, $o->role)],
            'boost.spend' => [
                fn (User $u, object $o) => app(CreditLotPolicy::class)->viewAny($u, $o->agence),
                fn (User $u, object $o) => app(PropertyBoostPolicy::class)->create($u, $o->bien),
            ],
        ];
    }
}
