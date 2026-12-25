<?php

namespace Tests\Feature\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\RentPeriod;
use App\Models\Lease;
use App\Services\Lease\LeaseRenewalService;
use App\Services\Model\LeaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\TestCase;

/**
 * TCK-3606 (P300.03, ADR-0041, amendement du 2026-12-25) — un bail en cours occupe les nuits d'un bien loué à la nuit, du
 * début à la fin effective comprise : au calendrier public, à la demande, à la confirmation et à l'export. À l'inverse, un
 * bail activé sur des séjours confirmés prévient l'agence, avant et après, sans rien refuser ni annuler.
 */
class SejoursSousBailTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-01 10:00:00');
        $this->buildStakeholders();
    }

    /** @param  array<string, mixed>  $attributs */
    private function bail(array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'property_id' => $this->property->id,
            'agency_id' => $this->agency->id,
            'landlord_id' => $this->landlord->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agency->id, 'first_name' => 'Awa', 'last_name' => 'Ndiaye'])->id,
            'type' => LeaseType::ResidentialRent,
            'status' => LeaseStatus::Active,
            'start_date' => '2026-12-10',
            'end_date' => '2027-01-31',
            'monthly_rent' => 300_000,
        ]);
    }

    private function sejour(string $du, string $au, BookingStatus $statut = BookingStatus::Confirmed): Booking
    {
        return $this->bookingOfClient(['status' => $statut, 'kind' => BookingKind::Stay, 'start_date' => $du, 'end_date' => $au]);
    }

    private function demander(string $du, string $au, ?int $voyageurs = 1): TestResponse
    {
        Sanctum::actingAs($this->client);

        return $this->postJson("/api/public/properties/{$this->property->slug}/booking-request", [
            'start_date' => $du, 'end_date' => $au, ...($voyageurs === null ? [] : ['guests' => $voyageurs]),
        ]);
    }

    /** @return list<array{start: string, end: string}> */
    private function nuitsPrises(string $du, string $au): array
    {
        return $this->getJson("/api/public/properties/{$this->property->slug}/availability?from={$du}&to={$au}")
            ->assertOk()->json('data.occupied');
    }

    private function refusee(string $du, string $au): void
    {
        $this->demander($du, $au)->assertStatus(422)->assertJsonPath('code', 'booking.dates_unavailable');
    }

    public function test_un_bail_actif_prend_les_nuits_jusqu_a_sa_fin_comprise(): void
    {
        $this->bail();

        $this->assertSame([['start' => '2026-12-10', 'end' => '2027-02-01']], $this->nuitsPrises('2026-12-01', '2027-03-01'));
        $this->refusee('2027-01-05', '2027-01-10');
        $this->refusee('2026-12-08', '2026-12-11');
        // Le dernier jour du bail compte ; le lendemain est libre, comme la veille du début.
        $this->refusee('2027-01-31', '2027-02-02');
        $this->assertSame(0, Booking::query()->count());
        $this->demander('2027-02-01', '2027-02-03')->assertCreated();
        $this->demander('2026-12-08', '2026-12-10')->assertCreated();
    }

    public function test_un_preavis_libere_les_nuits_apres_le_depart_et_un_bail_sans_fin_les_prend_toutes(): void
    {
        $bail = $this->bail(['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => '2026-12-31']);
        $this->assertSame([['start' => '2026-12-10', 'end' => '2027-01-01']], $this->nuitsPrises('2026-12-01', '2027-03-01'));
        $this->demander('2027-01-01', '2027-01-04')->assertCreated();

        $bail->forceFill(['status' => LeaseStatus::Active, 'end_date' => null, 'early_termination_effective_date' => null])->save();
        $this->assertSame([['start' => '2026-12-10', 'end' => '2027-03-01']], $this->nuitsPrises('2026-12-01', '2027-03-01'));
        $this->refusee('2028-05-01', '2028-05-03');
    }

    /** @param  array<string, mixed>  $attributs */
    #[DataProvider('bauxQuiNOccupentRien')]
    public function test_un_bail_qui_n_est_pas_en_cours_ne_prend_aucune_nuit(array $attributs): void
    {
        $this->bail($attributs);

        $this->assertSame([], $this->nuitsPrises('2026-12-01', '2027-03-01'));
        $this->demander('2027-01-05', '2027-01-10')->assertCreated();
    }

    /** @return array<string, array{array<string, mixed>}> */
    public static function bauxQuiNOccupentRien(): array
    {
        return [
            'brouillon' => [['status' => LeaseStatus::Draft]],
            'en signature' => [['status' => LeaseStatus::PendingSignature]],
            'résilié' => [['status' => LeaseStatus::Terminated]],
            'une vente' => [['type' => LeaseType::Sale, 'end_date' => null]],
        ];
    }

    public function test_une_demande_recue_avant_le_bail_ne_se_confirme_plus(): void
    {
        $this->demander('2027-01-05', '2027-01-10')->assertCreated();
        $demande = Booking::query()->sole();
        $this->bail();

        Sanctum::actingAs($this->agent);
        $this->getJson("/api/bookings/{$demande->id}")->assertOk()->assertJsonPath('data.abilities.confirm', false);
        $this->postJson("/api/bookings/{$demande->id}/confirm")->assertStatus(422)->assertJsonPath('code', 'booking.dates_unavailable');
        $this->assertSame(BookingStatus::Pending, $demande->fresh()->status);
    }

    /** TCK-2747 — la règle d'une candidature reste la sienne : elle se dépose, et c'est la confirmation qui juge le bail. */
    public function test_la_candidature_d_un_bien_au_mois_garde_sa_regle(): void
    {
        $this->property->update(['rent_period' => RentPeriod::Monthly]);
        $this->bail();

        $this->demander('2027-01-05', '2027-06-30', null)->assertCreated();
        $candidature = Booking::query()->sole();
        $this->assertSame(BookingKind::Application, $candidature->kind);
        Sanctum::actingAs($this->agent);
        $this->postJson("/api/bookings/{$candidature->id}/confirm")->assertStatus(409)->assertJsonPath('code', 'booking.property_already_leased');
    }

    public function test_l_export_porte_le_bail_sans_donnee_personnelle(): void
    {
        $bail = $this->bail();
        $this->bail(['status' => LeaseStatus::Draft, 'start_date' => '2028-01-01', 'end_date' => '2028-12-31']);
        Sanctum::actingAs($this->landlord);
        $chemin = (string) parse_url($this->postJson("/api/properties/{$this->property->id}/ical-token")->assertCreated()->json('data.url'), PHP_URL_PATH);
        $this->app['auth']->forgetGuards();

        $corps = $this->get($chemin)->assertOk()->getContent();

        $this->assertSame(1, substr_count($corps, 'BEGIN:VEVENT'));
        $this->assertStringContainsString("DTSTART;VALUE=DATE:20261210\r\nDTEND;VALUE=DATE:20270201\r\nSUMMARY:Indisponible", $corps);
        foreach (['Awa', 'Ndiaye', (string) $bail->reference_number] as $secret) {
            $this->assertStringNotContainsString($secret, $corps);
        }

        // Sans fin : une fin doit être écrite, deux ans après le début (ou après aujourd'hui, s'il a commencé).
        $bail->update(['end_date' => null]);
        $this->assertStringContainsString("DTSTART;VALUE=DATE:20261210\r\nDTEND;VALUE=DATE:20281210", $this->get($chemin)->assertOk()->getContent());
    }

    public function test_avant_l_activation_le_formulaire_recoit_les_sejours_confirmes(): void
    {
        $this->sejour('2026-11-10', '2026-11-12');
        $second = $this->sejour('2027-01-05', '2027-01-10');
        $premier = $this->sejour('2026-12-20', '2026-12-22');
        $apres = $this->sejour('2027-02-01', '2027-02-03');
        $this->sejour('2026-12-24', '2026-12-26', BookingStatus::Pending);
        $ligne = fn (Booking $s): array => [
            'id' => $s->id, 'reference_number' => $s->reference_number,
            'start_date' => $s->start_date->toDateString(), 'end_date' => $s->end_date->toDateString(),
        ];
        Sanctum::actingAs($this->landlord);

        // Sans bail : tous ceux à venir, les dates ne sont pas encore saisies.
        $this->getJson("/api/leases/defaults?property_id={$this->property->id}")->assertOk()
            ->assertJsonPath('data.confirmed_stays', [$ligne($premier), $ligne($second), $ligne($apres)]);

        // Pour un brouillon : ceux que ses dates croisent.
        $bail = $this->bail(['status' => LeaseStatus::Draft]);
        $this->getJson("/api/leases/defaults?property_id={$this->property->id}&lease_id={$bail->id}")->assertOk()
            ->assertJsonPath('data.confirmed_stays', [$ligne($premier), $ligne($second)]);

        $bail->update(['type' => LeaseType::Sale]);
        $this->getJson("/api/leases/defaults?property_id={$this->property->id}&lease_id={$bail->id}")->assertOk()
            ->assertJsonPath('data.confirmed_stays', []);
    }

    /** @return list<int> */
    private function prevenus(): array
    {
        return AppNotification::query()->where('code', NotificationCode::LeaseOverlapsConfirmedStays->value)
            ->orderBy('user_id')->pluck('user_id')->map(fn ($id): int => (int) $id)->all();
    }

    public function test_l_activation_sur_des_sejours_confirmes_previent_l_agence_sans_rien_annuler(): void
    {
        $second = $this->sejour('2027-01-05', '2027-01-10');
        $premier = $this->sejour('2026-12-20', '2026-12-22');
        $this->sejour('2027-02-01', '2027-02-03');
        $bail = $this->bail(['status' => LeaseStatus::Draft]);

        app(LeaseService::class)->activate($bail);

        $this->assertSame(LeaseStatus::Active, $bail->fresh()->status);
        $this->assertSame([BookingStatus::Confirmed, BookingStatus::Confirmed], [$premier->fresh()->status, $second->fresh()->status]);
        $equipe = [$this->landlord->id, $this->agent->id];
        sort($equipe);
        $this->assertSame($equipe, $this->prevenus());
        $avis = AppNotification::query()->where('code', NotificationCode::LeaseOverlapsConfirmedStays->value)->firstOrFail();
        $this->assertEquals([
            'reference' => $bail->reference_number, 'property' => $this->property->title, 'count' => 2,
            'start_date' => '2026-12-20', 'end_date' => '2026-12-22',
        ], $avis->params);
    }

    public function test_sans_sejour_sur_ses_dates_ou_pour_une_vente_l_activation_ne_previent_personne(): void
    {
        $this->sejour('2027-02-01', '2027-02-03');
        $this->sejour('2027-01-05', '2027-01-10', BookingStatus::Pending);
        app(LeaseService::class)->activate($this->bail(['status' => LeaseStatus::Draft]));
        $this->assertSame([], $this->prevenus());

        app(LeaseService::class)->activate($this->bail(['status' => LeaseStatus::Draft, 'type' => LeaseType::Sale, 'end_date' => null]));
        $this->assertSame([], $this->prevenus());
    }

    /** Sans agent sur le bien ni sur le bail, le bailleur serait seul prévenu : les admins de l'agence le sont. */
    public function test_sans_agent_sur_le_bien_les_admins_de_l_agence_sont_prevenus(): void
    {
        $admin = $this->agencyAdmin($this->agency);
        $this->property->collaborators()->delete();
        $this->sejour('2027-01-05', '2027-01-10');

        app(LeaseService::class)->activate($this->bail(['status' => LeaseStatus::Draft]));

        $this->assertContains($admin->id, $this->prevenus());
    }

    public function test_un_renouvellement_ne_actif_previent_aussi(): void
    {
        $parent = $this->bail(['start_date' => '2026-01-01', 'end_date' => '2026-12-31']);
        $this->sejour('2027-02-01', '2027-02-03');

        $enfant = app(LeaseRenewalService::class)->renew($parent, ['end_date' => '2027-12-31'], $this->agencyAdmin($this->agency));

        $this->assertSame(LeaseStatus::Active, $enfant->status);
        $this->assertContains($this->agent->id, $this->prevenus());
    }
}
