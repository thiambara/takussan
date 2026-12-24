<?php

namespace Tests\Feature\Jobs;

use App\Jobs\Lease\ApplyLateFeesJob;
use App\Jobs\SendLeasePaymentReminders;
use App\Models\Customer;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceWindow;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-3488 (P294.05, ADR-0147, point 2) — la fenêtre qui a couvert le dernier soir du délai de grâce le prolonge d'un jour.
 *
 * Loyer dû le 5, un jour de grâce : la pénalité tombe le 6 à 02:00, la relance « 1 jour de retard » à 08:00. Son dernier
 * soir est donc celui du 5.
 */
class GraceApresUneMaintenanceTest extends TestCase
{
    use RefreshDatabase;

    private LeasePayment $echeance;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo(Carbon::parse('2026-12-05 12:00:00'));
        $bail = Lease::factory()->active()->create([
            'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
            'currency' => Currency::XOF, 'late_fee_percent' => 5, 'late_fee_grace_days' => 1,
        ]);
        $this->echeance = LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Rent, 'amount' => 150_000, 'currency' => Currency::XOF,
            'status' => PaymentStatus::Pending, 'due_date' => '2026-12-05', 'late_fee_amount' => null, 'late_fee_applied_at' => null,
            'metadata' => null,
        ]);
    }

    private function fenetre(string $mode, string $debut, string $fin, ?string $levee = null): void
    {
        MaintenanceWindow::query()->create([
            'starts_at' => $debut, 'ends_at' => $fin, 'mode' => $mode, 'severity' => 'critical', 'cancelled_at' => $levee,
            'messages' => ['fr' => 'Maintenance'], 'banner_lead_minutes' => 0, 'created_by_id' => User::factory()->create()->id,
        ]);
    }

    /** @return array{penalite: bool, relance: bool} ce qui est posé après un passage des deux tâches */
    private function passage(string $quand): array
    {
        $this->travelTo(Carbon::parse($quand));
        app()->call([new ApplyLateFeesJob, 'handle']);
        app()->call([new SendLeasePaymentReminders, 'handle']);
        $lue = $this->echeance->fresh();

        return ['penalite' => $lue->late_fee_applied_at !== null, 'relance' => isset($lue->metadata['reminder_overdue_1_sent_at'])];
    }

    private const RIEN = ['penalite' => false, 'relance' => false];

    private const LES_DEUX = ['penalite' => true, 'relance' => true];

    /** @return array<string, array{string}> */
    public static function modes(): array
    {
        return ['lecture seule' => ['read_only'], 'arrêt complet' => ['down']];
    }

    #[DataProvider('modes')]
    public function test_la_grace_gagne_un_jour_quand_la_fenetre_a_couvert_son_dernier_soir(string $mode): void
    {
        $this->fenetre($mode, '2026-12-05 22:10:00', '2026-12-06 09:00:00');

        $this->assertSame(self::RIEN, $this->passage('2026-12-06 08:00:00'), 'fenêtre ouverte');
        $this->assertSame(self::RIEN, $this->passage('2026-12-06 10:00:00'), 'jour de grâce gagné');
        $this->assertSame(self::LES_DEUX, $this->passage('2026-12-07 08:00:00'), 'au-delà');
    }

    /** Finie avant minuit, elle a quand même pris la fin de la soirée. */
    public function test_une_fenetre_du_soir_finie_avant_minuit_compte(): void
    {
        $this->fenetre('down', '2026-12-05 20:00:00', '2026-12-05 23:30:00');

        $this->assertSame(self::RIEN, $this->passage('2026-12-06 08:00:00'));
        $this->assertSame(self::LES_DEUX, $this->passage('2026-12-07 08:00:00'));
    }

    /** Deux soirs couverts, deux jours. */
    public function test_chaque_soir_couvert_rend_un_jour(): void
    {
        $this->fenetre('read_only', '2026-12-05 22:00:00', '2026-12-06 23:00:00');

        $this->assertSame(self::RIEN, $this->passage('2026-12-07 08:00:00'));
        $this->assertSame(self::LES_DEUX, $this->passage('2026-12-08 08:00:00'));
    }

    /** @return array<string, array{array{string, string, string, ?string}|null}> */
    public static function sansEffet(): array
    {
        return [
            'aucune fenêtre' => [null],
            'fenêtre finie avant le dernier soir' => [['down', '2026-12-05 13:00:00', '2026-12-05 17:00:00', null]],
            'fenêtre de la veille au soir' => [['down', '2026-12-04 20:00:00', '2026-12-04 23:00:00', null]],
            'fenêtre ouverte après minuit' => [['down', '2026-12-06 00:30:00', '2026-12-06 01:30:00', null]],
            'annulée avant son début' => [['down', '2026-12-05 22:00:00', '2026-12-06 09:00:00', '2026-12-05 14:00:00']],
            'simple bandeau' => [['banner', '2026-12-05 22:00:00', '2026-12-06 09:00:00', null]],
        ];
    }

    /** @param  array{string, string, string, ?string}|null  $fenetre */
    #[DataProvider('sansEffet')]
    public function test_sans_soir_couvert_rien_ne_change(?array $fenetre): void
    {
        if ($fenetre !== null) {
            $this->fenetre(...$fenetre);
        }

        $this->assertSame(self::LES_DEUX, $this->passage('2026-12-06 08:00:00'));
    }
}
