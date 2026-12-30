<?php

namespace Tests\Feature\Admin\Platform;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\Lease\ConfirmEarlyTerminationsJob;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Support\EnvoisParCode;
use Tests\Support\OperateursPlateforme;

/**
 * P345.02 (TCK-3991 ; ADR-0048, amendement du 2026-12-26, point 2) — la console met fin au bail d'un hôte `individual` bloqué.
 * Avant, ni lui ni la plateforme n'y pouvaient rien : un bail sans fin retenait son effacement pour toujours.
 */
class FinDeBailParLaConsoleTest extends ApiTestCase
{
    use EnvoisParCode;
    use OperateursPlateforme;
    use RefreshDatabase;

    private const MOTIF = 'Fraude signalée, dossier 2026-345.';

    private User $hote;

    private User $locataire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->hote = User::factory()->hoteIndividuel()->create();
        $this->locataire = User::factory()->create();
        $this->hote->forceFill(['status' => UserStatus::Blocked])->save();
    }

    /** @param  array<string, mixed>  $champs */
    private function bail(array $champs = []): Lease
    {
        $agence = $this->hote->agencyAdminProfiles()->value('agency_id');

        return Lease::factory()->create($champs + [
            'property_id' => Property::factory()->deLHote($this->hote)->create()->id,
            'landlord_id' => $this->hote->id,
            'agency_id' => $agence,
            'tenant_id' => Customer::factory()->create(['agency_id' => $agence, 'user_id' => $this->locataire->id])->id,
            'type' => LeaseType::ResidentialRent,
            'status' => LeaseStatus::Active,
            'start_date' => now()->subYear()->toDateString(),
            'end_date' => null,
            'notice_period_days' => 60,
            'monthly_rent' => 200_000,
        ]);
    }

    /** @param  array<string, mixed>  $corps */
    private function finir(Lease $bail, array $corps = ['reason' => self::MOTIF])
    {
        return $this->postJson("/api/admin/leases/{$bail->id}/end", $corps);
    }

    private function effacer()
    {
        return $this->postJson("/api/admin/users/{$this->hote->id}/erase", ['reason' => self::MOTIF]);
    }

    public function test_le_bail_finit_au_terme_du_preavis_puis_le_compte_s_efface(): void
    {
        $bail = $this->bail();
        $caution = LeasePayment::factory()->create(['lease_id' => $bail->id, 'payer_id' => $bail->tenant_id, 'payment_type' => LeasePaymentType::Deposit, 'status' => PaymentStatus::Paid, 'amount' => 400_000]);
        $loyer = LeasePayment::factory()->create(['lease_id' => $bail->id, 'payer_id' => $bail->tenant_id, 'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Late, 'amount' => 200_000, 'due_date' => now()->subMonth()->toDateString(), 'period_start' => now()->subMonth()->startOfMonth()->toDateString(), 'paid_at' => null]);
        $terme = now()->startOfDay()->addDays(60)->toDateString();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->effacer()->assertStatus(422)
            ->assertJsonPath('obligations.0.gesture', 'end_lease_by_console')
            ->assertJsonPath('obligations.0.effective_date', $terme);

        $this->finir($bail)->assertOk()->assertJsonPath('data.effective_date', $terme);

        $bail->refresh();
        $this->assertSame([LeaseStatus::Terminating, $terme], [$bail->status, $bail->early_termination_effective_date->toDateString()]);
        $this->assertEquals(0, $bail->early_termination_penalty_amount);
        $this->assertSame(0, Invoice::query()->count());
        // Le motif de l'opérateur reste au journal : la fiche du bail se lit par le locataire.
        $this->assertNull($bail->early_termination_reason);
        $this->assertSame(self::MOTIF, Activity::query()->where('event', 'super_admin_lease_ended')->sole()->properties['reason']);

        $this->effacer()->assertStatus(422)
            ->assertJsonPath('obligations.0.gesture', 'await_lease_end')
            ->assertJsonPath('obligations.0.effective_date', $terme);

        $this->travelTo(now()->addDays(60)->setTime(10, 0));
        app()->call([new ConfirmEarlyTerminationsJob, 'handle']);
        $this->assertSame(LeaseStatus::Terminated, $bail->fresh()->status);
        $this->assertSame([PaymentStatus::Paid, PaymentStatus::Late], [$caution->fresh()->status, $loyer->fresh()->status]);

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->effacer()->assertStatus(202);
    }

    public function test_un_bail_a_terme_lointain_finit_sans_indemnite(): void
    {
        $bail = $this->bail(['end_date' => now()->addYears(2)->toDateString(), 'early_termination_penalty_months' => 2]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->finir($bail)->assertOk();

        $this->assertEquals(0, $bail->fresh()->early_termination_penalty_amount);
        $this->assertSame(0, Invoice::query()->count());
    }

    public function test_le_locataire_est_prevenu_avec_la_date_meme_sans_compte(): void
    {
        $terme = now()->startOfDay()->addDays(60)->toDateString();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->finir($this->bail())->assertOk();
        $avis = AppNotification::query()->where('user_id', $this->locataire->id)->sole();
        $this->assertSame(['lease.ended_by_platform', $terme], [$avis->code, $avis->params['effective_date']]);
        $this->assertStringNotContainsString('Fraude', json_encode($avis->params));

        $sansCompte = Customer::factory()->create(['user_id' => null, 'phone' => '+221 77 123 45 67']);
        $this->finir($this->bail(['tenant_id' => $sansCompte->id]))->assertOk();
        $envois = self::envoisALaDemande(NotificationCode::LeaseEndedByPlatform);
        $this->assertSame('+221771234567', $envois->last()[2]->routes['sms']);
    }

    /** @return iterable<string, array{string}> */
    public static function ouvertsAQuelquUn(): iterable
    {
        yield 'hôte actif' => ['hôte actif'];
        yield 'agence avec un agent' => ['agent'];
        yield 'agence standard' => ['standard'];
        yield 'vente' => ['vente'];
    }

    #[DataProvider('ouvertsAQuelquUn')]
    public function test_le_geste_est_ferme_quand_quelqu_un_d_autre_peut_agir(string $cas): void
    {
        $bail = $this->bail($cas === 'vente' ? ['type' => LeaseType::Sale] : []);
        match ($cas) {
            'hôte actif' => $this->hote->forceFill(['status' => UserStatus::Active])->save(),
            'agent' => AgentProfile::factory()->create(['user_id' => User::factory()->create()->id, 'agency_id' => $bail->agency_id]),
            'standard' => $bail->forceFill(['agency_id' => Agency::factory()->create()->id])->save(),
            'vente' => null,
        };
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->finir($bail)->assertForbidden()->assertJsonPath('code', 'lease.console_end_not_open');
        $this->assertSame(LeaseStatus::Active, $bail->fresh()->status);
        $this->assertNotSame('end_lease_by_console', $this->effacer()->json('obligations.0.gesture'));
    }

    public function test_un_bail_qui_finit_avant_le_terme_du_preavis_expire_seul(): void
    {
        $bail = $this->bail(['end_date' => now()->addDays(20)->toDateString()]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->effacer()->assertJsonPath('obligations.0.gesture', 'await_lease_end')
            ->assertJsonPath('obligations.0.effective_date', $bail->end_date->toDateString());
        $this->finir($bail)->assertStatus(422);
        $this->assertSame(LeaseStatus::Active, $bail->fresh()->status);
    }

    public function test_sans_motif_ou_sans_le_niveau_rien_ne_finit(): void
    {
        $bail = $this->bail();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->finir($bail, [])->assertStatus(422)->assertJsonValidationErrors('reason');

        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->finir($bail)->assertForbidden();

        $this->actingAsApi($this->operateur(PlatformProfileLevel::SuperAdmin));
        $this->finir($bail)->assertForbidden();
        $this->assertSame(LeaseStatus::Active, $bail->fresh()->status);
    }
}
