<?php

namespace Tests\Feature\Lease;

use App\Jobs\Lease\ExpireEndedLeasesJob;
use App\Models\Agency;
use App\Models\Announcement;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\AnnouncementSeverity;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\TenantOnboardingChecklist;
use App\Models\User;
use App\Notifications\LeaseEarlyTerminationNotification;
use App\Notifications\TenantInventoryReminderNotification;
use App\Notifications\TenantWelcomeNotification;
use App\Services\Account\AccountDeletionService;
use App\Services\Admin\PersonWho;
use App\Services\Announcements\AnnouncementResolver;
use App\Services\Dashboard\DashboardTenantService;
use App\Services\Lease\BauxEnCours;
use App\Services\Lease\LeaseAttention;
use App\Services\Messaging\MessagingReach;
use App\Services\Model\LeaseService;
use App\Services\Owners\OwnerDeparture;
use App\Services\Pdf\DocumentPdfService;
use App\Services\Property\GestesDuBien;
use App\Services\Reporting\PlatformMetricsSnapshotter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * ADR-0151 — une vente n'est pas une location : ce qu'elle émet, dure, donne et compte. Chaque règle se joue sur une
 * vente ET sur une location témoin, que rien ne doit changer.
 */
class UneVenteNEstPasUneLocationTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agence;

    private User $bailleur;

    private User $client;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Storage::fake(config('media-library.disk_name'));
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->andReturn('contrat'));

        $this->agence = Agency::factory()->create();
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->client = User::factory()->create();
        Sanctum::actingAs($this->bailleur);
    }

    private function bien(ContractType $contrat = ContractType::Sale): Property
    {
        return Property::factory()->published()->create([
            'user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id, 'contract_type' => $contrat,
        ]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function vente(array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'type' => LeaseType::Sale,
            'sale_price' => 45_000_000,
            'monthly_rent' => null,
            'deposit_amount' => null,
            'property_id' => $attributs['property_id'] ?? $this->bien()->id,
            'landlord_id' => $this->bailleur->id,
            'tenant_id' => $this->fiche()->id,
            'agency_id' => $this->agence->id,
            'start_date' => now()->toDateString(),
            'end_date' => null,
        ]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function location(array $attributs = []): Lease
    {
        return $this->vente($attributs + [
            'type' => LeaseType::ResidentialRent,
            'sale_price' => null,
            'monthly_rent' => 200_000,
            'property_id' => $attributs['property_id'] ?? $this->bien(ContractType::Rent)->id,
            'end_date' => now()->addYear()->toDateString(),
        ]);
    }

    /** La fiche du client dans l'agence : une par personne, comme en base. */
    private function fiche(?User $compte = null): Customer
    {
        $compte ??= $this->client;

        return Customer::query()->where('user_id', $compte->id)->first()
            ?? Customer::factory()->create(['user_id' => $compte->id, 'agency_id' => $this->agence->id]);
    }

    private function activer(Lease $contrat): TestResponse
    {
        return $this->post("/api/leases/{$contrat->id}/activate", ['contract' => UploadedFile::fake()->create('contrat.pdf', 20, 'application/pdf')], ['Accept' => 'application/json']);
    }

    /** @return array<string, int> le nombre d'échéances par type */
    private function echeances(Lease $contrat): array
    {
        return LeasePayment::query()->where('lease_id', $contrat->id)->toBase()
            ->selectRaw('payment_type, count(*) AS n')->groupBy('payment_type')->pluck('n', 'payment_type')
            ->map(fn ($n) => (int) $n)->all();
    }

    private function gestes(Lease $contrat, ?User $lecteur = null): array
    {
        Sanctum::actingAs($lecteur ?? $this->bailleur);
        $gestes = $this->getJson("/api/leases/{$contrat->id}")->assertOk()->json('data.abilities');
        Sanctum::actingAs($this->bailleur);

        return $gestes;
    }

    /* ─────────────── § 1 — l'échéancier (P326.01) ─────────────── */

    public function test_une_vente_activee_n_emet_que_son_acompte(): void
    {
        $sans = $this->vente();
        $this->activer($sans)->assertOk();
        $this->assertSame([], $this->echeances($sans));
        $this->assertFalse($this->gestes($sans)['generate_schedule'], 'rien à émettre');

        // Un loyer et des charges restés sur la ligne ne s'émettent pas davantage, avec ou sans fin.
        $avec = $this->vente(['deposit_amount' => 5_000_000, 'monthly_rent' => 300_000, 'monthly_charges' => 10_000, 'end_date' => now()->addMonths(2)->toDateString()]);
        $this->activer($avec)->assertOk();
        $this->assertSame(['deposit' => 1], $this->echeances($avec));
        $this->assertSame(5_000_000.0, (float) $avec->payments()->sole()->amount);

        $location = $this->location(['deposit_amount' => 400_000, 'end_date' => now()->addMonths(11)->toDateString()]);
        $this->activer($location)->assertOk();
        $this->assertSame(1, $this->echeances($location)['deposit']);
        $this->assertGreaterThanOrEqual(11, $this->echeances($location)['rent']);
    }

    /** L'acompte dont l'émission a échoué, ou annulé, se réémet à la main ; il ne se double pas. */
    public function test_l_emission_a_la_main_d_une_vente_n_ecrit_que_l_acompte_manquant(): void
    {
        $vente = $this->vente(['status' => LeaseStatus::Active, 'deposit_amount' => 5_000_000]);
        $this->assertTrue($this->gestes($vente)['generate_schedule']);

        $this->postJson("/api/leases/{$vente->id}/payments/generate-schedule")->assertOk()->assertJsonPath('data.payments_created', 1);
        $this->assertSame(['deposit' => 1], $this->echeances($vente));
        $this->assertFalse($this->gestes($vente)['generate_schedule']);
        $this->postJson("/api/leases/{$vente->id}/payments/generate-schedule")->assertStatus(422)->assertJsonPath('code', 'lease.schedule_exists');
        $this->assertSame(0, app(LeaseService::class)->generateScheduleIfMissing($vente));
    }

    public function test_la_migration_annule_les_loyers_a_zero_franc_encore_ouverts_des_ventes_et_eux_seuls(): void
    {
        $ligne = fn (Lease $contrat, LeasePaymentType $type, float $montant, PaymentStatus $statut) => LeasePayment::factory()->create([
            'lease_id' => $contrat->id, 'payer_id' => $contrat->tenant_id, 'payment_type' => $type, 'amount' => $montant, 'status' => $statut,
        ]);
        $vente = $this->vente(['status' => LeaseStatus::Active]);
        $location = $this->location(['status' => LeaseStatus::Active]);

        $annulees = [
            $ligne($vente, LeasePaymentType::Rent, 0, PaymentStatus::Pending),
            $ligne($vente, LeasePaymentType::Rent, 0, PaymentStatus::Late),
        ];
        $intactes = [
            [$ligne($vente, LeasePaymentType::Rent, 0, PaymentStatus::Paid), PaymentStatus::Paid],
            [$ligne($vente, LeasePaymentType::Rent, 300_000, PaymentStatus::Pending), PaymentStatus::Pending],
            [$ligne($vente, LeasePaymentType::Deposit, 0, PaymentStatus::Pending), PaymentStatus::Pending],
            [$ligne($location, LeasePaymentType::Rent, 0, PaymentStatus::Pending), PaymentStatus::Pending],
        ];

        $migration = require database_path('migrations/2026_12_25_377000_cancel_zero_rent_dues_of_sales.php');
        $migration->up();
        $migration->up();

        foreach ($annulees as $due) {
            $this->assertSame(PaymentStatus::Cancelled, $due->fresh()->status);
        }
        foreach ($intactes as [$due, $statut]) {
            $this->assertSame($statut, $due->fresh()->status);
        }
    }

    /* ─────────────── § 2 — la durée (P326.02) ─────────────── */

    public function test_une_vente_dont_la_fin_est_passee_reste_active_et_garde_le_bien(): void
    {
        $bien = $this->bien();
        $vente = $this->vente(['property_id' => $bien->id, 'deposit_amount' => 5_000_000, 'end_date' => now()->addMonths(2)->toDateString()]);
        $this->activer($vente)->assertOk();
        $vente->payments()->sole()->update(['status' => PaymentStatus::Paid, 'paid_at' => now()]);
        $location = $this->location(['status' => LeaseStatus::Active, 'end_date' => now()->addMonths(2)->toDateString()]);

        $this->travel(3)->months();
        app()->call([new ExpireEndedLeasesJob, 'handle']);

        $this->assertSame(LeaseStatus::Active, $vente->fresh()->status);
        $this->assertSame(LeaseStatus::Expired, $location->fresh()->status);
        $this->assertFalse($this->gestes($vente)['refund_deposit'], 'aucun acompte à restituer');
        $this->assertSame(0, Lease::query()->tap(fn ($q) => LeaseAttention::for($this->bailleur)->whereMotif($q, 'deposit_to_refund'))->count());
        $this->activer($this->vente(['property_id' => $bien->id]))->assertStatus(409)->assertJsonPath('code', 'lease.property_already_sold');
        // Sa fin passée ne ferme pas l'annulation, seul moyen de libérer le bien (ADR-0148).
        $this->assertTrue($this->gestes($vente)['request_early_termination']);
        $this->postJson("/api/leases/{$vente->id}/early-termination", ['effective_date' => now()->addDays(31)->toDateString()])->assertCreated();
    }

    public function test_une_vente_refuse_une_date_de_fin_a_la_creation_et_a_la_modification(): void
    {
        $bien = $this->bien();
        // Le bailleur ouvre un contrat pour un client de ses réservations ou de ses baux.
        $this->vente(['property_id' => $bien->id, 'status' => LeaseStatus::Terminated]);
        $corps = [
            'property_id' => $bien->id, 'tenant_id' => $this->fiche()->id, 'type' => 'sale', 'sale_price' => 45_000_000, 'start_date' => '2027-01-10',
        ];

        $refus = $this->postJson('/api/leases', $corps + ['end_date' => '2027-12-31'])->assertStatus(422)->assertJsonValidationErrors('end_date');
        $this->assertSame([__('errors.lease.sale_without_end_date')], $refus->json('errors.end_date'));
        $id = $this->postJson('/api/leases', $corps + ['end_date' => null])->assertCreated()->json('data.id');

        $this->patchJson("/api/leases/{$id}", ['end_date' => '2027-12-31'])->assertStatus(422)->assertJsonValidationErrors('end_date');
        $this->patchJson("/api/leases/{$id}", ['end_date' => null, 'payment_day' => 7])->assertOk();

        $location = $this->location();
        $this->patchJson("/api/leases/{$location->id}", ['end_date' => '2028-12-31'])->assertOk()->assertJsonPath('data.end_date', '2028-12-31');
    }

    /** La durée d'une candidature ne donne pas de fin à une vente. */
    public function test_une_vente_tiree_d_une_candidature_n_en_reprend_pas_la_duree(): void
    {
        $bien = $this->bien();
        $candidature = Booking::factory()->create([
            'property_id' => $bien->id, 'customer_id' => $this->fiche()->id, 'kind' => BookingKind::Application, 'status' => BookingStatus::Confirmed, 'term_months' => 12,
        ]);

        $this->postJson('/api/leases', [
            'property_id' => $bien->id, 'tenant_id' => $this->fiche()->id, 'booking_id' => $candidature->id, 'type' => 'sale', 'sale_price' => 45_000_000, 'start_date' => '2027-01-10',
        ])->assertCreated()->assertJsonPath('data.end_date', null);
    }

    /* ─────────────── § 3 — l'accueil (P326.04) ─────────────── */

    public function test_l_acheteur_n_est_pas_accueilli_en_locataire(): void
    {
        $vente = $this->vente();
        $location = $this->location();
        $this->activer($vente)->assertOk();
        $this->activer($location)->assertOk();

        Notification::assertSentToTimes($this->client, TenantWelcomeNotification::class, 1);
        Notification::assertSentTo($this->client, TenantWelcomeNotification::class, fn (TenantWelcomeNotification $avis) => $avis->toArray($this->client)['lease_id'] === $location->id);
        $this->assertNull($vente->fresh()->tenant_welcomed_at);
        $this->assertSame([$location->id], TenantOnboardingChecklist::query()->pluck('lease_id')->all());
    }

    /** Les listes nées avant la règle ne se réécrivent pas : elles ne relancent plus personne et ne se montrent plus. */
    public function test_la_liste_d_entree_ancienne_d_une_vente_ne_relance_personne(): void
    {
        $agent = User::factory()->withAgentProfile($this->agence)->create();
        $contrats = [$this->vente(['status' => LeaseStatus::Active]), $this->location(['status' => LeaseStatus::Active])];
        foreach ($contrats as $contrat) {
            TenantOnboardingChecklist::factory()->create(['lease_id' => $contrat->id, 'user_id' => $this->client->id]);
        }
        [$vente, $location] = $contrats;
        $this->travel(8)->days();

        $this->assertSame([$location->id], TenantOnboardingChecklist::query()->pending()->pluck('lease_id')->all());
        $this->assertSame([$location->id], Lease::query()->tap(fn ($q) => LeaseAttention::for($agent)->whereMotif($q, 'onboarding_incomplete'))->pluck('id')->all());
        $this->artisan('tenant-onboarding:remind')->assertSuccessful();
        Notification::assertSentToTimes($this->client, TenantInventoryReminderNotification::class, 1);

        Sanctum::actingAs($this->client);
        $this->getJson("/api/me/leases/{$vente->id}/onboarding-checklist")->assertOk()->assertJsonPath('data', null);
        $this->postJson("/api/me/leases/{$vente->id}/onboarding-checklist/documents_acknowledged/complete")->assertNotFound()->assertJsonPath('code', 'onboarding.checklist_not_found');
        $this->getJson("/api/me/leases/{$location->id}/onboarding-checklist")->assertOk()->assertJsonPath('data.lease_id', $location->id);
    }

    /* ─────────────── § 4 — le renouvellement (P326.05) ─────────────── */

    public function test_une_vente_ne_se_renouvelle_pas(): void
    {
        $vente = $this->vente();
        $this->activer($vente)->assertOk();
        $location = $this->location(['status' => LeaseStatus::Active]);

        foreach ([LeaseStatus::Active, LeaseStatus::Expired] as $statut) {
            $vente->forceFill(['status' => $statut])->save();
            $this->assertFalse($this->gestes($vente)['renew']);
            $this->postJson("/api/leases/{$vente->id}/renew", [])->assertStatus(422)->assertJsonPath('code', 'lease.sale_not_renewable');
            $this->assertSame($statut, $vente->fresh()->status);
        }
        $this->assertSame(0, Lease::query()->where('renewed_from_lease_id', $vente->id)->count());

        $this->assertTrue($this->gestes($location)['renew']);
        $this->postJson("/api/leases/{$location->id}/renew", ['end_date' => now()->addYears(2)->toDateString()])->assertCreated();
    }

    /** Un renouvellement de vente né avant la règle attend encore sa signature : il ne prend plus effet. */
    public function test_le_renouvellement_de_vente_en_attente_ne_s_active_plus(): void
    {
        $vente = $this->vente(['status' => LeaseStatus::Active]);
        $enfant = $this->vente(['property_id' => $vente->property_id, 'renewed_from_lease_id' => $vente->id, 'status' => LeaseStatus::PendingSignature]);

        $this->activer($enfant)->assertStatus(409)->assertJsonPath('code', 'lease.sale_not_renewable');
        $this->assertSame(LeaseStatus::PendingSignature, $enfant->fresh()->status);
        $this->assertSame(LeaseStatus::Active, $vente->fresh()->status);
        $this->assertTrue(BauxEnCours::placePrise($enfant), 'plus d\'exception pour la vente que renouvelle le contrat');
    }

    /* ─────────────── § 5 — l'annulation (P326.06) ─────────────── */

    public function test_l_acheteur_ne_rompt_pas_une_vente_signee_l_agence_et_le_vendeur_si(): void
    {
        $agent = User::factory()->withAgentProfile($this->agence)->create();
        $droits = fn (Lease $contrat, User $qui) => array_intersect_key($this->gestes($contrat, $qui), array_flip(['request_early_termination', 'cancel_early_termination', 'give_notice']));
        $date = ['effective_date' => now()->addDays(31)->toDateString()];

        foreach ([$this->bailleur, $agent] as $auteur) {
            $vente = $this->vente(['status' => LeaseStatus::Active]);
            $this->assertSame(['request_early_termination' => false, 'cancel_early_termination' => false, 'give_notice' => false], $droits($vente, $this->client));
            Sanctum::actingAs($this->client);
            $this->postJson("/api/leases/{$vente->id}/early-termination", $date)->assertForbidden();

            $this->assertTrue($droits($vente, $auteur)['request_early_termination']);
            Sanctum::actingAs($auteur);
            $this->postJson("/api/leases/{$vente->id}/early-termination", $date)->assertCreated();

            // Ni revenir sur l'annulation demandée par l'agence.
            $this->assertFalse($droits($vente, $this->client)['cancel_early_termination']);
            Sanctum::actingAs($this->client);
            $this->deleteJson("/api/leases/{$vente->id}/early-termination")->assertForbidden();
        }

        $location = $this->location(['status' => LeaseStatus::Active]);
        $this->assertSame(['request_early_termination' => true, 'cancel_early_termination' => false, 'give_notice' => true], $droits($location, $this->client));
        Sanctum::actingAs($this->client);
        $this->postJson("/api/leases/{$location->id}/early-termination", $date)->assertCreated();
        $this->deleteJson("/api/leases/{$location->id}/early-termination")->assertOk();
    }

    public function test_l_avis_d_annulation_d_une_vente_ne_parle_ni_de_bail_ni_de_resiliation(): void
    {
        $vente = $this->vente(['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => now()->addDays(31)]);
        $location = $this->location(['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => now()->addDays(31)]);

        foreach (['requested', 'cancelled', 'confirmed'] as $etape) {
            foreach (['fr' => '/\bbail\b|résili|locat/iu', 'en' => '/\blease|terminat|tenan/iu'] as $langue => $motsDeLocation) {
                app()->setLocale($langue);
                $textes = function (Lease $contrat) use ($etape): string {
                    $avis = new LeaseEarlyTerminationNotification($contrat, $etape);
                    $courriel = $avis->toMail($this->client);

                    return implode(' ', [$courriel->subject, ...$courriel->introLines, $avis->toArray($this->client)['title']]);
                };
                $this->assertDoesNotMatchRegularExpression($motsDeLocation, $textes($vente));
                $this->assertStringContainsString($vente->reference_number, $textes($vente));
                $this->assertStringNotContainsString('notifications.', $textes($vente));
                $this->assertMatchesRegularExpression($motsDeLocation, $textes($location));
            }
        }
    }

    /* ─────────────── § 6 — la vente conclue (P326.07) ─────────────── */

    /** Un bien passé « Vendu » conclut sa vente : plus rien ne retient les comptes, la fiche ni le bien. Il ne se revend pas. */
    public function test_une_vente_conclue_ne_retient_plus_ni_les_comptes_ni_la_fiche_ni_le_bien(): void
    {
        $agent = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $this->agence->id]);
        $retient = fn (Lease $contrat): array => [
            'acheteur' => app(AccountDeletionService::class)->collectOpenObligations($this->client) !== [],
            'vendeur' => app(AccountDeletionService::class)->collectOpenObligations($this->bailleur) !== [],
            'depart' => app(OwnerDeparture::class)->inventory($this->bailleur->ownerProfiles()->firstOrFail())['blocking']['leases'] > 0,
            'bien' => GestesDuBien::refusDeLaSuppression($contrat->property) === 'property.has_open_lease',
        ];
        $tout = ['acheteur' => true, 'vendeur' => true, 'depart' => true, 'bien' => true];
        $rien = array_map(fn () => false, $tout);

        $vente = $this->vente(['status' => LeaseStatus::Active]);
        $this->assertSame($tout, $retient($vente), 'signée, bien encore à vendre');
        Sanctum::actingAs($agent);
        $this->deleteJson("/api/customers/{$vente->tenant_id}")->assertStatus(422)->assertJsonPath('code', 'customer.attached_to_open_lease');

        $vente->property->update(['status' => PropertyStatus::Sold]);
        $this->assertSame($rien, $retient($vente), 'conclue');
        $this->activer($this->vente(['property_id' => $vente->property_id]))->assertStatus(409)->assertJsonPath('code', 'lease.property_already_sold');
        // Annulée en cours de route, elle n'est pas conclue.
        $vente->update(['status' => LeaseStatus::Terminating]);
        $this->assertSame($tout, $retient($vente));
        $vente->update(['status' => LeaseStatus::Active]);
        Lease::query()->whereKeyNot($vente->id)->forceDelete();

        // Une location garde ses effets, même sur un bien « Vendu ».
        $location = $this->location(['status' => LeaseStatus::Active]);
        $location->property->update(['status' => PropertyStatus::Sold]);
        $this->assertSame($tout, $retient($location));
        $location->forceDelete();

        $this->deleteJson("/api/properties/{$vente->property_id}")->assertSuccessful();
        $this->assertSame($rien, $retient($vente), 'le bien supprimé ne rouvre pas la vente');
        $this->deleteJson("/api/customers/{$vente->tenant_id}")->assertNoContent();
    }

    /* ─────────────── § 7 — l'espace de l'acheteur (P326.09) ─────────────── */

    /** @return array<string, mixed> ce que le compte du client reçoit au titre d'une location en cours */
    private function droitsDuLocataire(Property $bien): array
    {
        $client = User::query()->findOrFail($this->client->id);
        $annonce = Announcement::query()->create([
            'title' => ['fr' => 'Panne'], 'body' => ['fr' => 'Panne'], 'severity' => AnnouncementSeverity::Warning,
            'segment' => ['audiences' => ['tenants']], 'starts_at' => now()->subMinute(), 'ends_at' => now()->addDay(), 'is_active' => true,
        ]);
        Sanctum::actingAs($client);
        $droits = [
            'role' => in_array('tenant', $client->profileTypes()->all(), true),
            'role_precharge' => $client->load('tenantLeases')->hasActiveTenantLease(),
            'signaler' => $client->can('openRequests', MaintenanceRequest::class),
            'demande' => $this->postJson('/api/maintenance-requests', ['property_id' => $bien->id, 'title' => 'Fuite', 'category' => 'plumbing'])->status() === 201,
            'annonce' => app(AnnouncementResolver::class)->matches($annonce, $client),
            'cartes' => $this->getJson('/api/me/rent-summary')->assertOk()->json('data.lease') !== null,
            'accueil' => app(DashboardTenantService::class)->summary($client)['leases']['active'] > 0,
            'console' => in_array(PersonWho::TENANT, array_column(app(PersonWho::class)->forUserIds([$client->id])[$client->id] ?? [], 'kind'), true),
        ];
        Sanctum::actingAs($this->bailleur);

        return $droits;
    }

    public function test_l_acheteur_n_est_pas_un_locataire_et_garde_son_contrat_et_l_agence(): void
    {
        $agent = User::factory()->withAgentProfile($this->agence)->create();
        $vente = $this->vente(['status' => LeaseStatus::Active, 'agent_id' => $agent->id]);
        $this->assertSame([], array_filter($this->droitsDuLocataire($vente->property)));

        Sanctum::actingAs($this->client);
        $this->assertNull($this->getJson('/api/me/rent-summary')->json('data.schedule_state'));
        $this->getJson('/api/leases')->assertOk()->assertJsonPath('data.0.id', $vente->id);
        $this->getJson("/api/leases/{$vente->id}")->assertOk();
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('stream')->once()->andReturn(response('contrat')));
        $this->get("/api/leases/{$vente->id}/contract/pdf")->assertOk();
        $this->assertSame([], app(MessagingReach::class)->outOfReach($this->client, [$agent->id]), "l'agent de la vente reste joignable");
    }

    public function test_un_locataire_garde_ses_droits_meme_s_il_achete(): void
    {
        $location = $this->location(['status' => LeaseStatus::Terminating]);
        $tous = $this->droitsDuLocataire($location->property);
        $this->assertSame($tous, array_filter($tous), 'locataire en préavis');

        // La vente, plus récente, ne prend pas la place du logement.
        $vente = $this->vente(['status' => LeaseStatus::Active, 'start_date' => now()->addDay()->toDateString()]);
        $this->assertSame($tous, $this->droitsDuLocataire($location->property));
        Sanctum::actingAs($this->client);
        $this->getJson('/api/me/rent-summary')->assertJsonPath('data.lease.id', $location->id);
        $this->postJson('/api/maintenance-requests', ['property_id' => $vente->property_id, 'title' => 'Fuite', 'category' => 'plumbing'])->assertForbidden();
    }

    /* ─────────────── § 8 — les comptes de baux (P326.10) ─────────────── */

    /** @return array<string, int> ce que compte chaque lecteur de « baux actifs » et de fins à venir */
    private function comptes(): array
    {
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $this->agence->id]);
        Sanctum::actingAs($this->bailleur);
        $bailleur = $this->getJson('/api/dashboard/owner')->assertOk()->json('data.leases.active');
        Sanctum::actingAs($admin);
        $resume = $this->getJson('/api/leases/summary')->assertOk()->json('data');
        $agenda = '/api/calendar?types[]=lease_event&start_date='.now()->toDateString().'&end_date='.now()->addMonths(3)->toDateString();
        $comptes = [
            'compteur' => (int) $this->agence->fresh()->active_leases_count,
            'bailleur' => $bailleur,
            'agence' => $this->getJson('/api/dashboard/agency')->assertOk()->json('data.leases.active'),
            'statistiques' => $this->getJson("/api/agencies/{$this->agence->id}/stats")->assertOk()->json('data.active_leases_count'),
            'plateforme' => app(PlatformMetricsSnapshotter::class)->stocks(now())['leases_active'],
            'ending_soon' => $resume['motifs']['ending_soon'],
            'agenda' => count($this->getJson($agenda)->assertOk()->json('data')),
            'en_cours' => $resume['active'],
        ];
        Sanctum::actingAs($this->bailleur);

        return $comptes;
    }

    /** L'onglet « En cours » de la liste, lui, garde les ventes. */
    public function test_une_vente_n_est_ni_un_bail_actif_ni_une_fin_de_bail(): void
    {
        $vente = $this->vente();
        $this->activer($vente)->assertOk();
        // Une fin posée avant le correctif de la durée (§ 2).
        $vente->update(['end_date' => now()->addMonths(2)->toDateString()]);
        $this->assertSame(['en_cours' => 1], array_filter($this->comptes()));

        $location = $this->location(['end_date' => now()->addMonths(2)->toDateString()]);
        $this->activer($location)->assertOk();
        $comptes = $this->comptes();
        $this->assertSame(2, $comptes['en_cours']);
        unset($comptes['en_cours']);
        $this->assertSame(array_fill_keys(array_keys($comptes), 1), $comptes, 'la location, elle, compte partout');
    }

    public function test_la_migration_recompte_les_baux_actifs_de_chaque_agence(): void
    {
        $this->vente(['status' => LeaseStatus::Active]);
        $this->location(['status' => LeaseStatus::Active]);
        $this->location(['status' => LeaseStatus::Terminating]);
        $this->location(['status' => LeaseStatus::Terminated]);
        $this->location(['status' => LeaseStatus::Active])->delete();
        $this->agence->update(['active_leases_count' => 5]);
        $sansBail = Agency::factory()->create(['active_leases_count' => 3]);

        $migration = require database_path('migrations/2026_12_25_378800_recount_active_leases_of_agencies.php');
        $migration->up();
        $migration->up();

        $this->assertSame(2, (int) $this->agence->fresh()->active_leases_count);
        $this->assertSame(0, (int) $sansBail->fresh()->active_leases_count);
    }
}
