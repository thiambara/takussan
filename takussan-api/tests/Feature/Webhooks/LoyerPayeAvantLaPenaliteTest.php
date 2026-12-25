<?php

namespace Tests\Feature\Webhooks;

use App\Jobs\Lease\ApplyLateFeesJob;
use App\Jobs\SendLeasePaymentReminders;
use App\Models\Agency;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceWindow;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use RuntimeException;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * TCK-3486 (P294.01, ADR-0147) — un loyer payé dans le délai, dont la confirmation est refusée par un arrêt complet, ne
 * prend ni pénalité ni relance tant que l'appel refusé attend son rejeu. TCK-3737 (P315.03) — tombée sur une erreur, elle le
 * protège sept jours.
 */
class LoyerPayeAvantLaPenaliteTest extends TestCase
{
    use LeaseDueFixture;
    use RefreshDatabase;

    /** @var array{agency: Agency, lease: Lease, payment: LeasePayment, tenant: User, agent: User} */
    private array $bail;

    private static bool $panne = false;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();

        // Loyer dû le 1er, cinq jours de grâce : le 5 au soir, il est encore temps.
        $this->travelTo(Carbon::parse('2026-12-05 21:55:00'));
        $this->bail = $this->leaseDue(payment: $this->enAttente());
        $this->bail['lease']->update(['late_fee_grace_days' => 5]);
    }

    /** @return array<string, mixed> */
    private function enAttente(): array
    {
        return ['status' => PaymentStatus::Pending, 'due_date' => '2026-12-01', 'late_fee_amount' => null, 'late_fee_applied_at' => null];
    }

    private function fenetre(string $mode): void
    {
        MaintenanceWindow::query()->create([
            'starts_at' => '2026-12-05 22:10:00', 'ends_at' => '2026-12-06 09:00:00', 'mode' => $mode, 'severity' => 'critical',
            'messages' => ['fr' => 'Maintenance'], 'banner_lead_minutes' => 0, 'created_by_id' => User::factory()->create()->id,
        ]);
        Cache::flush();
    }

    private function payerPuisRecevoirLeRefus(): IntegrationWebhookLog
    {
        $this->fakeWave();
        Sanctum::actingAs($this->bail['tenant']);
        $this->postJson("/api/lease-payments/{$this->bail['payment']->id}/initiate", ['provider' => 'wave'])->assertOk();
        $this->app['auth']->forgetGuards();

        $this->fenetre('down');
        $this->travelTo(Carbon::parse('2026-12-05 22:15:00'));
        $this->waveWebhook('spy_txn_1', 150_000)->assertStatus(503);

        return IntegrationWebhookLog::query()->sole();
    }

    private function penalitesLe(string $quand): void
    {
        $this->travelTo(Carbon::parse($quand));
        app()->call([new ApplyLateFeesJob, 'handle']);
    }

    private function relancesLe(string $quand): void
    {
        $this->travelTo(Carbon::parse($quand));
        app()->call([new SendLeasePaymentReminders, 'handle']);
    }

    private function relance(LeasePayment $echeance): bool
    {
        return array_filter(array_keys($echeance->fresh()->metadata ?? []), fn (string $cle): bool => str_starts_with($cle, 'reminder_')) !== [];
    }

    public function test_le_loyer_paye_a_temps_est_solde_sans_penalite_meme_rejoue_des_jours_plus_tard(): void
    {
        $refusee = $this->payerPuisRecevoirLeRefus();
        $echeance = $this->bail['payment'];

        // La fenêtre est ouverte le 6, finie le 8 : l'appel attend toujours.
        foreach (['2026-12-06 02:00:00', '2026-12-08 02:00:00'] as $nuit) {
            $this->penalitesLe($nuit);
            $this->assertNull($echeance->fresh()->late_fee_applied_at, $nuit);
        }
        $this->relancesLe('2026-12-08 08:00:00');
        $this->assertFalse($this->relance($echeance));

        $this->travelTo(Carbon::parse('2026-12-08 08:30:00'));
        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/webhook-logs/{$refusee->id}/replay")->assertOk()->assertJsonPath('data.matched_count', 1);
        $this->penalitesLe('2026-12-09 02:00:00');

        $this->assertSame([PaymentStatus::Paid, null], [$echeance->fresh()->status, $echeance->fresh()->late_fee_amount]);
    }

    public function test_l_appel_refuse_ne_protege_que_l_echeance_qu_il_paie(): void
    {
        $this->payerPuisRecevoirLeRefus();
        $voisine = LeasePayment::factory()->create($this->enAttente() + [
            'lease_id' => $this->bail['lease']->id, 'payer_id' => $this->bail['payment']->payer_id, 'amount' => 80_000, 'currency' => 'XOF',
        ]);

        $this->penalitesLe('2026-12-08 02:00:00');
        $this->relancesLe('2026-12-08 08:00:00');

        $this->assertNull($this->bail['payment']->fresh()->late_fee_applied_at);
        $this->assertSame('4000.00', (string) $voisine->fresh()->late_fee_amount);
        $this->assertTrue($this->relance($voisine));
    }

    /** Personne n'a payé, mais payer était refusé : la nuit et le matin de la fenêtre passent, les deux tâches rattrapent. */
    #[TestWith(['read_only'])]
    #[TestWith(['down'])]
    public function test_ni_penalite_ni_relance_pendant_la_fenetre(string $mode): void
    {
        $echeance = $this->bail['payment'];
        $echeance->update(['due_date' => '2026-12-05']);
        $this->bail['lease']->update(['late_fee_grace_days' => 1]);
        $this->fenetre($mode);

        $this->penalitesLe('2026-12-06 02:00:00');
        $this->relancesLe('2026-12-06 08:00:00');
        $this->assertNull($echeance->fresh()->late_fee_applied_at);
        $this->assertFalse($this->relance($echeance));

        $this->penalitesLe('2026-12-07 02:00:00');
        $this->relancesLe('2026-12-07 08:00:00');
        $this->assertSame('7500.00', (string) $echeance->fresh()->late_fee_amount);
        $this->assertTrue($this->relance($echeance));
    }

    /** Un échec refusé n'est pas un paiement reçu ; et le refus pour maintenance protège jusqu'au rejeu, au-delà de sept jours. */
    public function test_seul_un_paiement_en_attente_de_rejeu_protege(): void
    {
        $refusee = $this->payerPuisRecevoirLeRefus();
        $this->penalitesLe('2026-12-20 02:00:00');
        $this->assertNull($this->bail['payment']->fresh()->late_fee_applied_at);

        $refusee->forceFill(['event_type' => 'failed'])->save();
        $this->penalitesLe('2026-12-21 02:00:00');
        $this->assertNotNull($this->bail['payment']->fresh()->late_fee_applied_at);
    }

    /** Le `paid` du loyer, authentifié, tombe en erreur 500 : l'écriture de l'échéance échoue. */
    private function payerPuisTomberEnErreur(): void
    {
        $this->fakeWave();
        Sanctum::actingAs($this->bail['tenant']);
        $this->postJson("/api/lease-payments/{$this->bail['payment']->id}/initiate", ['provider' => 'wave'])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->travelTo(Carbon::parse('2026-12-05 22:00:00'));
        $this->recevoirEnErreur();
    }

    private function recevoirEnErreur(): void
    {
        self::$panne = true;
        LeasePayment::updating(fn () => self::$panne ? throw new RuntimeException('panne') : null);
        $this->waveWebhook('spy_txn_1', 150_000)->assertStatus(500);
        self::$panne = false;
    }

    /**
     * TCK-3737 (P315.03) — quel que soit le motif de l'échec, sept jours après la réception. Loyer dû le 4, deux jours de
     * grâce : au huitième jour, le jalon J+7 est encore dans son rattrapage (TCK-739), et la relance reprend.
     */
    public function test_un_paiement_tombe_en_erreur_protege_son_echeance_sept_jours(): void
    {
        $this->bail['payment']->update(['due_date' => '2026-12-04']);
        $this->bail['lease']->update(['late_fee_grace_days' => 2]);
        $this->payerPuisTomberEnErreur();
        $echeance = $this->bail['payment'];
        $this->assertSame(['status' => 'failed', 'error_code' => 'exception'], IntegrationWebhookLog::query()->sole()->only(['status', 'error_code']));

        foreach (['2026-12-06', '2026-12-08', '2026-12-12'] as $jour) {
            $this->penalitesLe("{$jour} 02:00:00");
            $this->relancesLe("{$jour} 08:00:00");
            $this->assertNull($echeance->fresh()->late_fee_applied_at, $jour);
            $this->assertFalse($this->relance($echeance), $jour);
        }

        $this->penalitesLe('2026-12-13 02:00:00');
        $this->relancesLe('2026-12-13 08:00:00');
        $this->assertSame('7500.00', (string) $echeance->fresh()->late_fee_amount);
        $this->assertTrue($this->relance($echeance));
    }

    /** Les nouveaux essais du fournisseur ne prolongent rien : c'est la première réception qui compte. */
    public function test_un_nouvel_essai_en_erreur_ne_prolonge_pas_les_sept_jours(): void
    {
        $this->payerPuisTomberEnErreur();
        $this->travelTo(Carbon::parse('2026-12-08 21:00:00'));
        $this->recevoirEnErreur();

        $this->penalitesLe('2026-12-13 02:00:00');
        $this->assertNotNull($this->bail['payment']->fresh()->late_fee_applied_at);
    }

    public function test_un_paiement_non_authentifie_ne_protege_rien(): void
    {
        $this->payerPuisTomberEnErreur();
        IntegrationWebhookLog::query()->sole()->forceFill(['authenticated_at' => null])->save();

        $this->penalitesLe('2026-12-08 02:00:00');
        $this->relancesLe('2026-12-08 08:00:00');

        $this->assertNotNull($this->bail['payment']->fresh()->late_fee_applied_at);
        $this->assertTrue($this->relance($this->bail['payment']));
    }

    /** Une pénalité déjà posée ne se retire pas d'office : réglé ensuite, le loyer la laisse due. */
    public function test_une_penalite_deja_posee_reste_apres_la_confirmation(): void
    {
        $this->payerPuisTomberEnErreur();
        $this->penalitesLe('2026-12-13 02:00:00');
        $this->travelTo(Carbon::parse('2026-12-14 08:00:00'));
        $this->waveWebhook('spy_txn_1', 150_000)->assertOk();

        $echeance = $this->bail['payment']->fresh();
        $this->assertSame([PaymentStatus::Paid, '7500.00', null], [$echeance->status, (string) $echeance->late_fee_amount, $echeance->late_fee_paid_at]);
        $this->assertSame('2026-12-05 22:00:00', $echeance->paid_at->toDateTimeString());
    }

    /** Lemon Squeezy annonce le numéro de sa commande, pas celui du checkout : c'est `custom_data` qui désigne l'échéance. */
    public function test_une_commande_lemon_squeezy_refusee_protege_aussi_son_echeance(): void
    {
        $echeance = $this->bail['payment'];
        $integration = Integration::factory()->create([
            'agency_id' => $this->bail['agency']->id, 'provider' => 'lemon_squeezy', 'is_active' => true,
            'credentials' => ['api_key' => 'k', 'signing_secret' => 'secret-ls', 'store_id' => '1'],
        ]);
        $echeance->forceFill([
            'transaction_id' => 'checkout-uuid',
            'metadata' => ['gateway' => ['provider' => 'lemon_squeezy', 'transaction_id' => 'checkout-uuid', 'integration_id' => $integration->id]],
        ])->save();
        $this->fenetre('down');
        $this->travelTo(Carbon::parse('2026-12-05 22:15:00'));
        $corps = json_encode([
            'meta' => ['event_name' => 'order_created', 'custom_data' => ['payment_id' => (string) $echeance->id, 'payment_type' => LeasePayment::class]],
            'data' => ['id' => 'commande-1', 'attributes' => ['total' => 15_000_000, 'currency' => 'XOF', 'status' => 'paid']],
        ]);
        $this->call('POST', '/api/webhooks/payments/lemon_squeezy/'.$integration->webhook_token, [], [], [], [
            'CONTENT_TYPE' => 'application/json', 'HTTP_X_SIGNATURE' => hash_hmac('sha256', $corps, 'secret-ls'),
        ], $corps)->assertStatus(503);

        $this->penalitesLe('2026-12-08 02:00:00');

        $this->assertNull($echeance->fresh()->late_fee_applied_at);
    }
}
