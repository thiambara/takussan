<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformPayoutStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Plan;
use App\Models\PlatformPayout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\EncaissementsPlateforme;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

class PlatformPayoutTest extends TestCase
{
    use EncaissementsPlateforme;
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_close_period_aggregates_paid_payments_and_freezes_fee(): void
    {
        $actor = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $this->subscribe($agency, feePct: 5);

        // Two booking payments at fee=5%, one paid before period_end, one after.
        $payment1 = $this->bookingPayment($agency, amount: 100_000, paidAt: '2026-04-15 10:00:00');
        $payment2 = $this->bookingPayment($agency, amount: 200_000, paidAt: '2026-05-01 10:00:00');
        $this->bookingPayment($agency, amount: 999_999, paidAt: '2026-06-01 10:00:00'); // out of window

        $this->assertSame('5.00', $payment1->refresh()->platform_fee_pct_at_payment);
        $this->assertSame('5.00', $payment2->refresh()->platform_fee_pct_at_payment);

        $response = $this->postJson('/api/admin/payouts/close-period', [
            'agency_id' => $agency->id,
            'period_end' => '2026-05-31',
        ])->assertCreated();

        $payouts = $response->json('data');
        $this->assertCount(1, $payouts);
        $payout = PlatformPayout::query()->firstOrFail();

        // gross = 300_000 ; fee = 5% × 300_000 = 15_000 ; net = 285_000.
        $this->assertSame('300000.00', (string) $payout->gross_amount);
        $this->assertSame('15000.00', (string) $payout->platform_fee_amount);
        $this->assertSame('285000.00', (string) $payout->net_amount);
        $this->assertSame(PlatformPayoutStatus::Pending, $payout->status);
        $this->assertSame(2, BookingPayment::query()->where('platform_payout_id', $payout->id)->count());

        $this->assertTrue(Activity::query()
            ->where('event', 'super_admin_payout_period_closed')
            ->where('causer_id', $actor->id)
            ->exists());
    }

    public function test_close_period_is_idempotent_and_returns_409_on_replay(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $this->subscribe($agency, feePct: 2);
        $this->bookingPayment($agency, amount: 100_000, paidAt: '2026-05-15 10:00:00');

        $this->postJson('/api/admin/payouts/close-period', [
            'agency_id' => $agency->id,
            'period_end' => '2026-05-31',
        ])->assertCreated();

        $this->postJson('/api/admin/payouts/close-period', [
            'agency_id' => $agency->id,
            'period_end' => '2026-05-31',
        ])->assertStatus(409);

        $this->assertSame(1, PlatformPayout::query()->count());
    }

    public function test_invalid_status_transition_returns_422(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $payout = PlatformPayout::factory()->paid()->create(['agency_id' => $agency->id]);

        $this->postJson("/api/admin/payouts/{$payout->id}/approve")
            ->assertStatus(422);
    }

    public function test_full_happy_path_pending_to_paid(): void
    {
        // TCK-594 (ADR-0039 §4) — deux super-admins distincts : celui qui approuve ne paie pas.
        $closer = $this->actingAsRole('super_admin');
        $approver = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);
        $payout = PlatformPayout::factory()->create(['agency_id' => $agency->id, 'closed_by_id' => $closer->id]);

        $this->postJson("/api/admin/payouts/{$payout->id}/approve")
            ->assertOk()
            ->assertJsonPath('data.status', PlatformPayoutStatus::Approved->value)
            ->assertJsonPath('data.approved_by', $approver->id);

        $this->actingAs($closer);
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", [
            'processed_at' => '2026-05-15T12:00:00Z',
            'payment_reference' => 'WIRE-42',
            'metadata' => ['bank_ref' => 'WIRE-42'],
        ])
            ->assertOk()
            ->assertJsonPath('data.status', PlatformPayoutStatus::Paid->value)
            ->assertJsonPath('data.paid_by_id', $closer->id)
            ->assertJsonPath('data.payment_reference', 'WIRE-42');

        $this->assertTrue(Activity::query()->where('event', 'super_admin_payout_approved')->exists());
        $this->assertTrue(Activity::query()->where('event', 'super_admin_payout_marked_paid')->exists());
    }

    public function test_cancel_releases_attached_payments(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $this->subscribe($agency, feePct: 5);
        $this->bookingPayment($agency, amount: 100_000, paidAt: '2026-05-15 10:00:00');

        $this->postJson('/api/admin/payouts/close-period', [
            'agency_id' => $agency->id,
            'period_end' => '2026-05-31',
        ])->assertCreated();

        $payout = PlatformPayout::query()->firstOrFail();
        $this->assertSame(1, BookingPayment::query()->where('platform_payout_id', $payout->id)->count());

        $this->postJson("/api/admin/payouts/{$payout->id}/cancel", [
            'reason' => 'Erreur de période',
        ])->assertOk()->assertJsonPath('data.status', PlatformPayoutStatus::Cancelled->value);

        $this->assertSame(0, BookingPayment::query()->where('platform_payout_id', $payout->id)->count());

        // After cancel, the same period can be re-closed with the released payments.
        $this->postJson('/api/admin/payouts/close-period', [
            'agency_id' => $agency->id,
            'period_end' => '2026-05-31',
        ])->assertCreated();
    }

    public function test_breakdown_uses_bounded_query_count(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $this->subscribe($agency, feePct: 4);

        for ($i = 0; $i < 5; $i++) {
            $this->bookingPayment($agency, amount: 10_000 * ($i + 1), paidAt: '2026-05-15 10:00:00');
            $this->leasePayment($agency, amount: 20_000 * ($i + 1), paidAt: '2026-05-15 10:00:00');
        }

        $this->postJson('/api/admin/payouts/close-period', [
            'agency_id' => $agency->id,
            'period_end' => '2026-05-31',
        ])->assertCreated();

        $payout = PlatformPayout::query()->firstOrFail();

        DB::enableQueryLog();
        DB::flushQueryLog();

        $response = $this->getJson("/api/admin/payouts/{$payout->id}")->assertOk();

        $aggregateQueries = collect(DB::getQueryLog())
            ->filter(fn ($q) => str_contains($q['query'], 'COUNT(*)') && str_contains($q['query'], 'platform_fee_pct_at_payment'))
            ->count();

        DB::disableQueryLog();

        $this->assertLessThanOrEqual(2, $aggregateQueries, 'Breakdown must run in ≤ 2 aggregate queries.');
        $this->assertSame(5, $response->json('data.breakdown.booking.count'));
        $this->assertSame(5, $response->json('data.breakdown.lease.count'));
    }

    public function test_agency_admin_can_read_their_own_payouts_via_me_endpoint(): void
    {
        $agency = Agency::factory()->create();
        $this->actingAsRole('agency_admin', ['agency' => $agency]);

        $mine = PlatformPayout::factory()->create(['agency_id' => $agency->id]);
        $other = PlatformPayout::factory()->create(['agency_id' => Agency::factory()->create()->id]);

        $response = $this->getJson('/api/me/payouts')->assertOk();

        $ids = collect($response->json('data'))->pluck('id')->all();
        $this->assertContains($mine->id, $ids);
        $this->assertNotContains($other->id, $ids);
    }

    /**
     * TCK-3043 (AC1) — l'aperçu et la clôture sont UN calcul : mêmes agences, comptes, brut,
     * commission et net ; et l'aperçu seul n'écrit rien (ni reversement, ni rattachement, ni journal).
     */
    public function test_l_apercu_de_cloture_annonce_ce_que_la_cloture_cree_sans_rien_ecrire(): void
    {
        $this->actingAsRole('super_admin');
        $a = Agency::factory()->create(['name' => 'Agence Alpha']);
        $b = Agency::factory()->create(['name' => 'Agence Bêta']);
        $this->subscribe($a, feePct: 5);
        $this->subscribe($b, feePct: 3);
        $this->bookingPayment($a, amount: 100_000, paidAt: '2026-05-10 10:00:00');
        $this->leasePayment($a, amount: 50_000, paidAt: '2026-05-12 10:00:00');
        $this->bookingPayment($b, amount: 33_333, paidAt: '2026-05-20 10:00:00');
        $frozen = Agency::factory()->create(['status' => AgencyStatus::Suspended]);
        $this->bookingPayment($frozen, amount: 10_000, paidAt: '2026-05-20 10:00:00');
        $activities = Activity::query()->count();

        $preview = $this->postJson('/api/admin/payouts/close-period/preview', ['period_end' => '2026-05-31'])->assertOk();

        $this->assertSame(0, PlatformPayout::query()->count());
        $this->assertSame(0, BookingPayment::query()->whereNotNull('platform_payout_id')->count());
        $this->assertSame(0, LeasePayment::query()->whereNotNull('platform_payout_id')->count());
        $this->assertSame($activities, Activity::query()->count());
        $this->assertSame(64, strlen((string) $preview->json('fingerprint')));
        $this->assertSame([['agency_id' => $frozen->id, 'agency' => ['id' => $frozen->id, 'name' => $frozen->name], 'reason' => 'agency_not_active']], $preview->json('excluded'));
        $this->assertSame([[
            'currency' => 'XOF', 'payments_count' => 3, 'gross' => '183333.00', 'fee' => '8500.00', 'net' => '174833.00',
        ]], $preview->json('totals'));

        $close = $this->postJson('/api/admin/payouts/close-period', [
            'period_end' => '2026-05-31',
            'expected_fingerprint' => $preview->json('fingerprint'),
        ])->assertCreated();

        $annonce = collect($preview->json('would_create'))->map(fn (array $p) => [
            $p['agency']['id'], $p['agency']['name'], $p['payments_count'], $p['gross'], $p['fee'], $p['net'], $p['period_start'], $p['period_end'],
        ])->sortBy(0)->values()->all();
        $cree = PlatformPayout::query()->orderBy('agency_id')->with('agency')->get()->map(fn (PlatformPayout $p) => [
            $p->agency_id, $p->agency->name,
            BookingPayment::query()->where('platform_payout_id', $p->id)->count() + LeasePayment::query()->where('platform_payout_id', $p->id)->count(),
            (string) $p->gross_amount, (string) $p->platform_fee_amount, (string) $p->net_amount,
            $p->period_start->toDateString(), $p->period_end->toDateString(),
        ])->sortBy(0)->values()->all();
        $this->assertSame($annonce, $cree);
        $this->assertSame([
            [$a->id, 'Agence Alpha', 2, '150000.00', '7500.00', '142500.00', '2026-05-10', '2026-05-31'],
            [$b->id, 'Agence Bêta', 1, '33333.00', '1000.00', '32333.00', '2026-05-20', '2026-05-31'],
        ], $cree);
        $this->assertSame('Agence Alpha', collect($close->json('data'))->firstWhere('agency_id', $a->id)['agency']['name']);
    }

    /** TCK-3043 (AC2) — un paiement éligible arrivé entre l'aperçu et la clôture : 409, rien d'écrit. */
    public function test_une_cloture_sur_un_apercu_perime_est_refusee_sans_rien_ecrire(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $this->subscribe($agency, feePct: 5);
        $this->bookingPayment($agency, amount: 100_000, paidAt: '2026-05-10 10:00:00');

        $fingerprint = $this->postJson('/api/admin/payouts/close-period/preview', ['period_end' => '2026-05-31'])->assertOk()->json('fingerprint');
        $this->assertSame($fingerprint, $this->postJson('/api/admin/payouts/close-period/preview', ['period_end' => '2026-05-31'])->json('fingerprint'));

        $this->bookingPayment($agency, amount: 20_000, paidAt: '2026-05-11 10:00:00');

        $this->postJson('/api/admin/payouts/close-period', ['period_end' => '2026-05-31', 'expected_fingerprint' => $fingerprint])
            ->assertStatus(409)->assertJsonPath('code', 'platform_payout.preview_stale');
        $this->postJson('/api/admin/payouts/close-period', ['agency_id' => $agency->id, 'period_end' => '2026-05-31', 'expected_fingerprint' => $fingerprint])
            ->assertStatus(409);
        $this->assertSame(0, PlatformPayout::query()->count());
        $this->assertSame(0, BookingPayment::query()->whereNotNull('platform_payout_id')->count());

        // Sans empreinte : le comportement d'avant.
        $this->postJson('/api/admin/payouts/close-period', ['period_end' => '2026-05-31'])->assertCreated();
        $this->assertSame('120000.00', (string) PlatformPayout::query()->sole()->gross_amount);
    }

    /**
     * TCK-3043 (AC3) — `actionable_by_me` reflète les quatre yeux des gestes, sans les décider :
     * Mariama clôture, Ibrahima approuve.
     */
    public function test_ce_qui_attend_mon_geste_suit_la_regle_des_quatre_yeux(): void
    {
        $ibrahima = $this->actingAsRole('super_admin');
        $mariama = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);
        $payout = PlatformPayout::factory()->create([
            'agency_id' => $agency->id, 'closed_by_id' => $mariama->id, 'net_amount' => 95_000, 'currency' => 'XOF',
        ]);
        PlatformPayout::factory()->paid()->create(['agency_id' => Agency::factory()->create()->id, 'net_amount' => 10_000, 'currency' => 'XOF']);

        $this->getJson('/api/admin/payouts/summary')->assertOk()
            ->assertJsonPath('data.actionable_by_me', ['to_approve' => 0, 'to_pay' => 0])
            ->assertJsonPath('data.stages.to_approve', ['count' => 1, 'net_total' => [['currency' => 'XOF', 'net' => '95000.00']]])
            ->assertJsonPath('data.stages.paid.count', 1)
            ->assertJsonPath('data.stages.cancelled', ['count' => 0, 'net_total' => []]);
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertForbidden()->assertJsonPath('code', 'segregation.approve');

        $this->actingAs($ibrahima);
        $this->getJson('/api/admin/payouts/summary')->assertJsonPath('data.actionable_by_me', ['to_approve' => 1, 'to_pay' => 0]);
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertOk();
        $this->getJson('/api/admin/payouts/summary')
            ->assertJsonPath('data.actionable_by_me', ['to_approve' => 0, 'to_pay' => 0])
            ->assertJsonPath('data.stages.to_pay.count', 1);
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", ['processed_at' => '2026-06-01T10:00:00Z', 'payment_reference' => 'VIR-1'])
            ->assertForbidden()->assertJsonPath('code', 'segregation.pay');

        $this->actingAs($mariama);
        $this->getJson('/api/admin/payouts/summary')->assertJsonPath('data.actionable_by_me', ['to_approve' => 0, 'to_pay' => 1]);

        // Le bénéficiaire, membre de l'agence, ne voit rien à faire — et le geste le refuse.
        $member = $this->actingAsRole('super_admin');
        AgencyAdminProfile::factory()->create(['user_id' => $member->id, 'agency_id' => $agency->id]);
        $this->getJson('/api/admin/payouts/summary')->assertJsonPath('data.actionable_by_me', ['to_approve' => 0, 'to_pay' => 0]);
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", ['processed_at' => '2026-06-01T10:00:00Z', 'payment_reference' => 'VIR-1'])
            ->assertForbidden();
    }

    /** TCK-3043 (AC4) — la liste nomme l'agence et les mains, en un nombre de requêtes constant. */
    public function test_la_liste_nomme_l_agence_et_les_mains_sans_requete_par_ligne(): void
    {
        $viewer = $this->actingAsRole('super_admin');
        $make = function (int $n): void {
            for ($i = 0; $i < $n; $i++) {
                $closer = User::factory()->create(['first_name' => 'Mariama', 'last_name' => "Diop{$i}"]);
                $approver = User::factory()->create();
                PlatformPayout::factory()->create([
                    'agency_id' => Agency::factory()->create()->id,
                    'closed_by_id' => $closer->id,
                    'approved_by' => $approver->id,
                    'paid_by_id' => $approver->id,
                ]);
            }
        };
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/admin/payouts?per_page=50')->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };

        $make(3);
        $trois = $count();
        $make(27);
        $trente = $count();

        $this->assertSame($trois, $trente, 'Le nombre de requêtes croît avec le nombre de lignes.');
        $this->actingAs($viewer);
        $row = $this->getJson('/api/admin/payouts?per_page=50')->assertOk()->json('data.0');
        $payout = PlatformPayout::query()->with(['agency', 'closer'])->findOrFail($row['id']);
        $this->assertSame(['id' => $payout->agency_id, 'name' => $payout->agency->name], $row['agency']);
        $this->assertSame(['id' => $payout->closed_by_id, 'name' => $payout->closer->nameWithoutContact()], $row['closed_by']);
        $this->assertStringStartsWith('Mariama Diop', $row['closed_by']['name']);
        $this->assertNotNull($row['approver']);
        $this->assertNotNull($row['paid_by']);
    }

    /** TCK-3043 (AC5) — `show` rend les lignes du reversement ; la ventilation ne change pas. */
    public function test_le_detail_liste_les_paiements_du_reversement(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $this->subscribe($agency, feePct: 5);
        $this->bookingPayment($agency, amount: 100_000, paidAt: '2026-05-03 10:00:00');
        $this->bookingPayment($agency, amount: 40_000, paidAt: '2026-05-01 10:00:00');
        $lease = $this->leasePayment($agency, amount: 50_000, paidAt: '2026-05-02 10:00:00');
        $this->leasePayment($agency, amount: 20_000, paidAt: '2026-05-04 10:00:00');
        $this->postJson('/api/admin/payouts/close-period', ['agency_id' => $agency->id, 'period_end' => '2026-05-31'])->assertCreated();
        $payout = PlatformPayout::query()->sole();

        $data = $this->getJson("/api/admin/payouts/{$payout->id}")->assertOk()->json('data');

        $this->assertSame(4, $data['payments_count']);
        $this->assertCount(4, $data['payments']);
        $this->assertSame(['2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04'], array_map(fn (array $p) => substr($p['paid_at'], 0, 10), $data['payments']));
        $ligne = $data['payments'][1];
        $this->assertSame(['lease_payment', $lease->id, $lease->reference_number], [$ligne['type'], $ligne['id'], $ligne['reference_number']]);
        $this->assertSame(['50000.00', '2500.00', '47500.00', 'XOF', false], [$ligne['gross'], $ligne['fee'], $ligne['net'], $ligne['currency'], $ligne['late_fee_only']]);
        $this->assertSame($lease->lease->property->title, $ligne['property']['title']);
        foreach ($data['payments'] as $p) {
            $this->assertNotEmpty($p['reference_number']);
            $this->assertNotEmpty($p['property']['title']);
        }
        $nets = array_sum(array_map(fn (array $p) => (float) $p['net'], $data['payments']));
        $this->assertSame((float) $payout->net_amount, $nets);
        $this->assertEquals([
            'booking' => ['count' => 2, 'gross' => 140000.0, 'fees' => 7000.0],
            'lease' => ['count' => 2, 'gross' => 70000.0, 'fees' => 3500.0],
            'invoice' => ['count' => 0, 'gross' => 0.0, 'fees' => 0.0],
        ], $data['breakdown']);
    }

    /** TCK-3043 — la même ressource sert l'agence : ni le nom des opérateurs ni les lignes n'y sortent. */
    public function test_l_espace_de_l_agence_ne_lit_ni_les_noms_des_operateurs_ni_les_lignes(): void
    {
        $agency = Agency::factory()->create();
        $closer = User::factory()->create();
        $payout = PlatformPayout::factory()->create(['agency_id' => $agency->id, 'closed_by_id' => $closer->id]);
        $this->actingAsRole('agency_admin', ['agency' => $agency]);

        foreach ([$this->getJson('/api/me/payouts')->assertOk()->json('data.0'), $this->getJson("/api/me/payouts/{$payout->id}")->assertOk()->json('data')] as $row) {
            foreach (['agency', 'closed_by', 'approver', 'paid_by', 'payments', 'payments_count'] as $key) {
                $this->assertArrayNotHasKey($key, $row);
            }
        }
    }

    /** TCK-3043 (AC6) — `viewer` et `support` n'entrent ni dans le résumé, ni dans l'aperçu, ni dans la liste. */
    public function test_viewer_et_support_ne_lisent_pas_les_reversements(): void
    {
        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $level) {
            $this->agirEnOperateur($level);
            $this->getJson('/api/admin/payouts/summary')->assertForbidden();
            $this->postJson('/api/admin/payouts/close-period/preview', ['period_end' => '2026-05-31'])->assertForbidden();
            $this->getJson('/api/admin/payouts')->assertForbidden();
        }
        $this->assertSame(0, PlatformPayout::query()->count());
    }

    private function subscribe(Agency $agency, float $feePct = 0): AgencySubscription
    {
        $plan = Plan::query()->create([
            'code' => 'plan-'.uniqid(),
            'label' => 'Test Plan',
            'monthly_price_xof' => 0,
            'platform_fee_pct' => $feePct,
            'trial_days' => 0,
            'limits' => [],
            'is_active' => true,
            'sort_order' => 0,
        ]);

        return AgencySubscription::query()->create([
            'agency_id' => $agency->id,
            'plan_id' => $plan->id,
            'status' => AgencySubscriptionStatus::Active,
            'current_period_start' => now()->subMonth(),
            'current_period_end' => now()->addMonth(),
        ]);
    }

    private function bookingPayment(Agency $agency, int $amount, string $paidAt): BookingPayment
    {
        $property = Property::factory()->create(['agency_id' => $agency->id]);
        $booking = Booking::factory()->create([
            'property_id' => $property->id,
            'agency_id' => $agency->id,
        ]);

        // TCK-733 — soldé par l'intégration de la plateforme : seul ce qu'elle encaisse se reverse.
        return $this->soldeParLaPlateforme(BookingPayment::factory()->create([
            'booking_id' => $booking->id,
            'amount' => $amount,
            'status' => PaymentStatus::Paid,
            'paid_at' => $paidAt,
        ]));
    }

    private function leasePayment(Agency $agency, int $amount, string $paidAt): LeasePayment
    {
        $lease = Lease::factory()->create(['agency_id' => $agency->id]);

        return $this->soldeParLaPlateforme(LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'amount' => $amount,
            'status' => PaymentStatus::Paid,
            'paid_at' => $paidAt,
        ]));
    }

    /** TCK-2743 (lot 3) — la date du virement, reçue avec décalage : l'instant désigné. */
    public function test_processed_at_recu_avec_decalage_est_l_instant_designe(): void
    {
        $closer = $this->actingAsRole('super_admin');
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['is_verified' => true]);
        $payout = PlatformPayout::factory()->create(['agency_id' => $agency->id, 'closed_by_id' => $closer->id]);
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")->assertOk();

        $this->actingAs($closer);
        $this->postJson("/api/admin/payouts/{$payout->id}/mark-paid", [
            'processed_at' => '2026-05-15T12:00:00+02:00',
            'payment_reference' => 'WIRE-43',
        ])->assertOk();

        $this->assertSame('2026-05-15 10:00:00', $payout->refresh()->getRawOriginal('processed_at'));
    }

    /** TCK-4095 (P395.01) — un virement fait ne se date pas dans l'avenir. */
    public function test_un_virement_ne_se_date_pas_dans_le_futur(): void
    {
        $this->travelTo('2026-12-10 09:00:00');
        $this->actingAsRole('super_admin');
        $payout = PlatformPayout::factory()->create([
            'agency_id' => Agency::factory()->create()->id,
            'status' => PlatformPayoutStatus::Approved,
            'approved_by' => User::factory()->create()->id,
        ]);
        $url = "/api/admin/payouts/{$payout->id}/mark-paid";

        $this->postJson($url, ['processed_at' => '2026-12-11T00:00:00Z', 'payment_reference' => 'VIR-9'])
            ->assertStatus(422)->assertJsonValidationErrors(['processed_at']);
        $this->assertSame(PlatformPayoutStatus::Approved, $payout->refresh()->status);

        // Le jour même, tel que l'écran l'envoie.
        $this->postJson($url, ['processed_at' => '2026-12-10T00:00:00.000Z', 'payment_reference' => 'VIR-9'])->assertOk();
    }

    /** TCK-4095 (P395.02) — une période qui n'est pas finie ne se clôt pas, ni ne se prévisualise. */
    public function test_une_periode_a_venir_ne_se_clot_pas(): void
    {
        $this->travelTo('2026-12-10 09:00:00');
        $this->actingAsRole('super_admin');

        foreach (['/api/admin/payouts/close-period/preview', '/api/admin/payouts/close-period'] as $url) {
            $this->postJson($url, ['period_end' => '2026-12-31'])
                ->assertStatus(422)->assertJsonValidationErrors(['period_end']);
        }

        $this->postJson('/api/admin/payouts/close-period/preview', ['period_end' => '2026-12-10'])->assertOk();
    }
}
