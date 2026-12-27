<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentProvider;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\Support\LeaseDueFixture;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-602 (AC10) — la console « Paiements ». Le jeu est construit PAR LE CHEMIN RÉEL : les échecs
 * d'échéance viennent de webhooks `failed` traités par `applyEventToMatchingPayment` (l'échéance
 * reste `pending`, TCK-593), jamais d'une fabrique qui écrirait `status = failed`.
 */
class PaymentSupervisionTest extends TestCase
{
    use LeaseDueFixture, OperateursPlateforme, RefreshDatabase;

    private const FAILED = 'checkout.session.payment_failed';

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
    }

    public function test_summary_and_list_count_failures_by_last_failed_at_and_survive_a_new_attempt(): void
    {
        $spy = $this->fakeWave();
        $pending = ['status' => PaymentStatus::Pending, 'due_date' => now()->addDays(5)->toDateString(), 'late_fee_amount' => 0, 'late_fee_applied_at' => null];

        // Deux échéances Wave : un checkout chacune, puis l'échec de ce checkout.
        $a = $this->leaseDue(payment: $pending);
        $integrationA = Integration::query()->where('agency_id', $a['agency']->id)->firstOrFail();
        $b = $this->leaseDue(payment: $pending);
        $integrationB = Integration::query()->where('agency_id', $b['agency']->id)->firstOrFail();

        Sanctum::actingAs($a['tenant']);
        $this->postJson("/api/lease-payments/{$a['payment']->id}/initiate", ['provider' => 'wave'])->assertOk();
        Sanctum::actingAs($b['tenant']);
        $this->postJson("/api/lease-payments/{$b['payment']->id}/initiate", ['provider' => 'wave'])->assertOk();
        $this->waveWebhook('spy_txn_1', null, self::FAILED, $integrationA)->assertOk();
        $this->waveWebhook('spy_txn_2', null, self::FAILED, $integrationB)->assertOk();

        // L'une est ré-initiée, sa session une fois expirée : la nouvelle tentative ne doit pas effacer l'échec.
        $this->travel(config('payments.checkout_reuse_minutes') + 1)->minutes();
        Sanctum::actingAs($a['tenant']);
        $this->postJson("/api/lease-payments/{$a['payment']->id}/initiate", ['provider' => 'wave'])->assertOk();
        $this->assertCount(3, $spy->checkouts);

        foreach ([$a['payment'], $b['payment']] as $payment) {
            $payment->refresh();
            $this->assertSame(PaymentStatus::Pending, $payment->status, 'TCK-593 : un échec laisse l\'échéance ouverte.');
            $this->assertNotNull($payment->metadata['gateway']['last_failed_at'] ?? null);
        }

        // Une réservation Wave en échec, par le même chemin.
        $booking = BookingPayment::factory()->create([
            'booking_id' => Booking::factory()->create([
                'property_id' => Property::factory()->create(['agency_id' => $a['agency']->id])->id,
                'customer_id' => Customer::factory()->create(['agency_id' => $a['agency']->id])->id,
                'agency_id' => $a['agency']->id,
                'status' => BookingStatus::Confirmed,
                'currency' => Currency::XOF,
            ])->id,
            'amount' => 20000,
            'currency' => Currency::XOF,
            'status' => PaymentStatus::Pending,
            'payment_type' => BookingPaymentType::Deposit,
        ]);
        app(PaymentGatewayService::class)->initiate($booking, PaymentProvider::Wave);
        $this->waveWebhook('spy_txn_4', null, self::FAILED, $integrationA)->assertOk();
        $this->assertSame(PaymentStatus::Pending, $booking->refresh()->status, 'ADR-0160 : l\'échec s\'écrit sur le checkout.');

        // Une échéance Orange Money en retard.
        LeasePayment::factory()->create([
            'lease_id' => $b['lease']->id,
            'amount' => 80000,
            'currency' => Currency::XOF,
            'status' => PaymentStatus::Late,
            'due_date' => now()->subDays(2)->toDateString(),
            'metadata' => ['gateway' => ['provider' => 'orange_money', 'transaction_id' => 'om_602']],
        ]);

        // Trois webhooks Wave authentifiés qui n'apparient rien.
        foreach (['inconnu_1', 'inconnu_2', 'inconnu_3'] as $txn) {
            $this->waveWebhook($txn, null, 'checkout.session.completed', $integrationB)->assertOk();
        }
        $this->assertSame(3, IntegrationWebhookLog::query()->where('matched_count', 0)->count());

        $this->actingAsRole('super_admin');
        $summary = $this->getJson('/api/admin/payments/summary')->assertOk()->json('data.last_7_days');
        $this->assertSame(['failed' => 3, 'late' => 0, 'unmatched' => 3], $summary['wave']);
        $this->assertSame(0, $summary['orange_money']['failed']);
        $this->assertSame(1, $summary['orange_money']['late']);

        $failed = $this->getJson('/api/admin/payments?filter[status]=failed')->assertOk()->json('data');
        $this->assertCount(3, $failed);
        $lease = collect($failed)->where('type', 'lease_payment');
        $this->assertEqualsCanonicalizing([$a['payment']->id, $b['payment']->id], $lease->pluck('id')->all());
        $this->assertSame(['pending'], $lease->pluck('status')->unique()->values()->all());
        $this->assertSame([$booking->id], collect($failed)->where('type', 'booking_payment')->pluck('id')->values()->all());

        $this->getJson('/api/admin/payments?filter[status]=late&filter[provider]=orange_money')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.reason', 'late');
        $this->getJson('/api/admin/payments?filter[status]=failed&filter[agency_id]='.$b['agency']->id)
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $b['payment']->id);
        $this->getJson('/api/admin/payments?filter[status]=unknown')->assertStatus(422);
    }

    /**
     * TCK-1432 (P162.06) — « en retard » se lit par `LeasePayment::overdue()` : une échéance
     * `pending` échue d'un bail SANS pénalité (que `LateFeeCalculator` ne passe jamais `late`) est
     * comptée, par son échéance dans la période. Les paiements de réservation n'y entrent plus :
     * rien n'écrit `late` sur eux, et ils n'ont pas d'échéance.
     */
    public function test_an_unpaid_due_installment_without_late_fee_counts_as_late_and_bookings_never_do(): void
    {
        $om = ['gateway' => ['provider' => 'orange_money', 'transaction_id' => 'om_1432']];
        $due = $this->leaseDue(payment: [
            'status' => PaymentStatus::Pending,
            'due_date' => now()->subDays(3)->toDateString(),
            'late_fee_amount' => 0,
            'late_fee_applied_at' => null,
            'metadata' => $om,
        ]);
        $due['lease']->update(['late_fee_percent' => 0]);

        // Pas encore échue, et échue hors des deux fenêtres : ni l'une ni l'autre ne compte.
        foreach ([now()->addDays(2), now()->subDays(40)] as $date) {
            LeasePayment::factory()->create([
                'lease_id' => $due['lease']->id,
                'amount' => 150_000,
                'currency' => Currency::XOF,
                'status' => PaymentStatus::Pending,
                'due_date' => $date->toDateString(),
                'metadata' => $om,
            ]);
        }

        // Un paiement de réservation forcé à `late` : la supervision ne le lit plus.
        BookingPayment::factory()->create([
            'booking_id' => Booking::factory()->create([
                'property_id' => Property::factory()->create(['agency_id' => $due['agency']->id])->id,
                'customer_id' => Customer::factory()->create(['agency_id' => $due['agency']->id])->id,
                'agency_id' => $due['agency']->id,
                'currency' => Currency::XOF,
            ])->id,
            'amount' => 20000,
            'currency' => Currency::XOF,
            'status' => PaymentStatus::Late,
            'payment_method' => 'wave',
            'payment_type' => BookingPaymentType::Deposit,
        ]);

        $this->actingAsRole('super_admin');
        $summary = $this->getJson('/api/admin/payments/summary')->assertOk()->json('data');
        $this->assertSame(1, $summary['last_7_days']['orange_money']['late']);
        $this->assertSame(1, $summary['last_30_days']['orange_money']['late']);
        $this->assertSame(0, $summary['last_30_days']['wave']['late']);

        $late = $this->getJson('/api/admin/payments?filter[status]=late')->assertOk()->json('data');
        $this->assertSame([$due['payment']->id], collect($late)->pluck('id')->all());
        $this->assertSame(['lease_payment'], collect($late)->pluck('type')->unique()->values()->all());
        $this->assertSame('pending', $late[0]['status']);
    }

    /**
     * P198.05 (TCK-2034) — une restitution de caution échue n'est pas « en retard » (c'est l'agence
     * qui la doit, `LeasePayment::isOverdue()`) : elle paraît sous son propre motif, `refund_due`.
     * Une échéance d'un bail supprimé ne paraît sous aucun motif.
     */
    public function test_p198_05_une_restitution_echue_a_son_motif_et_un_bail_supprime_ne_compte_pas(): void
    {
        $om = ['gateway' => ['provider' => 'orange_money', 'transaction_id' => 'om_19805']];
        $due = $this->leaseDue(payment: [
            'status' => PaymentStatus::Pending,
            'due_date' => now()->subDays(3)->toDateString(),
            'late_fee_amount' => 0,
            'late_fee_applied_at' => null,
            'metadata' => $om,
        ]);
        $due['lease']->update(['late_fee_percent' => 0]);

        $echeance = fn (array $attrs) => LeasePayment::factory()->create($attrs + [
            'lease_id' => $due['lease']->id,
            'amount' => 150_000,
            'currency' => Currency::XOF,
            'status' => PaymentStatus::Pending,
            'due_date' => now()->subDays(2)->toDateString(),
            'metadata' => $om,
        ]);
        $restitution = $echeance(['payment_type' => LeasePaymentType::DepositRefund]);
        $echeance(['payment_type' => LeasePaymentType::DepositRefund, 'due_date' => now()->addDays(5)->toDateString()]);

        $bailSupprime = Lease::factory()->create([
            'agency_id' => $due['agency']->id,
            'property_id' => $due['lease']->property_id,
        ]);
        $echeance(['lease_id' => $bailSupprime->id, 'payment_type' => LeasePaymentType::Rent]);
        $echeance(['lease_id' => $bailSupprime->id, 'payment_type' => LeasePaymentType::DepositRefund]);
        $bailSupprime->delete();

        $this->actingAsRole('super_admin');
        $summary = $this->getJson('/api/admin/payments/summary')->assertOk()->json('data');
        $this->assertSame(1, $summary['last_30_days']['orange_money']['late']);

        $late = $this->getJson('/api/admin/payments?filter[status]=late')->assertOk()->json('data');
        $this->assertSame([$due['payment']->id], collect($late)->pluck('id')->all());

        $this->getJson('/api/admin/payments?filter[status]=refund_due')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $restitution->id)
            ->assertJsonPath('data.0.reason', 'refund_due')
            ->assertJsonPath('data.0.due_date', now()->subDays(2)->toDateString());

        $tout = collect($this->getJson('/api/admin/payments')->assertOk()->json('data'));
        $this->assertEqualsCanonicalizing(
            ["late-{$due['payment']->id}", "refund_due-{$restitution->id}"],
            $tout->map(fn (array $r) => "{$r['reason']}-{$r['id']}")->all(),
        );
    }

    /**
     * P223.03 (TCK-2173) — `bookingBase` écarte une réservation supprimée, comme `leaseBase` un bail
     * supprimé depuis TCK-2034 : l'échec de paiement d'une réservation supprimée ne paraît pas.
     */
    public function test_p223_03_un_echec_d_une_reservation_supprimee_ne_parait_pas(): void
    {
        $echec = fn (Booking $booking) => BookingPayment::factory()->essaiEchoue(now()->subDay())->create(['booking_id' => $booking->id]);
        $vivante = Booking::factory()->create();
        $supprimee = Booking::factory()->create();
        $garde = $echec($vivante);
        $echec($supprimee);
        $supprimee->delete();

        $this->actingAsRole('super_admin');
        $echecs = $this->getJson('/api/admin/payments?filter[status]=failed')->assertOk()->json('data');

        $this->assertSame([$garde->id], collect($echecs)->pluck('id')->all());
    }

    /**
     * TCK-3042 — le jeu connu de la maquette : neuf loyers en retard (dont « LPY-QVISQG », sans fournisseur) et un
     * acompte en échec. La file « à suivre » (`failed,late`) nomme chaque ligne, trie par retard puis par montant,
     * totalise TOUT l'ensemble ; le résumé compte « sans fournisseur » (clé `none`) et ses totaux.
     *
     * @return array{agency: Agency, booking: BookingPayment, sans: LeasePayment}
     */
    private function jeuConnu(): array
    {
        $agence = Agency::factory()->create(['name' => 'Dakar Immo', 'currency' => Currency::XOF]);
        $loyers = [
            ['Appartement Mermoz', 'Moussa', 'Diop', 'orange_money', 3_255_000, 28],
            ['Villa Hydrobase', 'Bineta', 'Faye', 'wave', 2_795_000, 18],
            ['Villa F4 Saly Portudal', 'Awa', 'Ndiaye', 'orange_money', 1_570_000, 18],
            ['Duplex Mbour 4', 'Aliou', 'Ndiaye', 'orange_money', 1_430_000, 18],
            ['Maison Grand Thiès', 'Ousmane', 'Sarr', 'wave', 1_060_000, 18],
            ['Maison Sor', 'Coumba', 'Diallo', 'wave', 990_000, 18],
            ['Studio Point E', 'Fatou', 'Sow', 'wave', 630_000, 12],
            ['Appartement Ouakam', 'Cheikh', 'Ba', null, 630_000, 9],
            ['Studio Mbour Centre', 'Ndeye', 'Gueye', 'wave', 280_000, 5],
        ];
        $sans = null;
        foreach ($loyers as [$bien, $prenom, $nom, $fournisseur, $montant, $retard]) {
            $locataire = Customer::factory()->create(['agency_id' => $agence->id, 'first_name' => $prenom, 'last_name' => $nom]);
            $bail = Lease::factory()->create([
                'agency_id' => $agence->id,
                'tenant_id' => $locataire->id,
                'property_id' => Property::factory()->create(['agency_id' => $agence->id, 'title' => $bien])->id,
                'currency' => Currency::XOF,
                'late_fee_percent' => 0,
            ]);
            $ligne = LeasePayment::factory()->create([
                'lease_id' => $bail->id,
                'reference_number' => $fournisseur === null ? 'LPY-QVISQG' : 'LPY-'.strtoupper(substr(md5($bien), 0, 6)),
                'amount' => $montant,
                'currency' => Currency::XOF,
                'status' => PaymentStatus::Pending,
                'due_date' => now()->subDays($retard)->toDateString(),
                'late_fee_amount' => 0,
                'late_fee_applied_at' => null,
                // « Sans fournisseur » : aucun checkout, aucun moyen de paiement.
                'payment_method' => $fournisseur,
                'metadata' => $fournisseur === null ? null : ['gateway' => ['provider' => $fournisseur]],
            ]);
            if ($fournisseur === null) {
                $sans = $ligne;
            }
        }

        $voyageur = Customer::factory()->create(['agency_id' => $agence->id, 'first_name' => 'Lamine', 'last_name' => 'Faye']);
        $booking = BookingPayment::factory()->essaiEchoue(now()->subHours(2))->create([
            'booking_id' => Booking::factory()->create([
                'property_id' => Property::factory()->create(['agency_id' => $agence->id, 'title' => 'Séjour Almadies'])->id,
                'customer_id' => $voyageur->id,
                'agency_id' => $agence->id,
                'currency' => Currency::XOF,
            ])->id,
            'amount' => 180_000,
            'currency' => Currency::XOF,
            'payment_method' => 'wave',
        ]);

        return ['agency' => $agence, 'booking' => $booking, 'sans' => $sans];
    }

    public function test_tck_3042_la_file_a_suivre_est_nommee_triee_par_retard_et_totalisee(): void
    {
        ['agency' => $agence, 'booking' => $booking, 'sans' => $sans] = $this->jeuConnu();
        $this->actingAsRole('super_admin');

        $reponse = $this->getJson('/api/admin/payments?filter[status]=failed,late&per_page=20')->assertOk();
        $lignes = collect($reponse->json('data'));
        $this->assertCount(10, $lignes);

        // Retard décroissant, puis montant décroissant ; l'échec (sans échéance) en dernier.
        $this->assertSame(
            ['Appartement Mermoz', 'Villa Hydrobase', 'Villa F4 Saly Portudal', 'Duplex Mbour 4', 'Maison Grand Thiès', 'Maison Sor', 'Studio Point E', 'Appartement Ouakam', 'Studio Mbour Centre', 'Séjour Almadies'],
            $lignes->pluck('property.title')->all(),
        );
        $this->assertSame([28, 18, 18, 18, 18, 18, 12, 9, 5, null], $lignes->pluck('days_late')->all());

        $premiere = $lignes->first();
        $this->assertSame(['id' => $agence->id, 'name' => 'Dakar Immo'], $premiere['agency']);
        $this->assertSame(['name' => 'Moussa Diop'], $premiere['counterparty'], 'Le nom seul : ni téléphone ni e-mail.');

        $sansFournisseur = $lignes->firstWhere('id', $sans->id);
        $this->assertSame('LPY-QVISQG', $sansFournisseur['reference_number']);
        $this->assertNull($sansFournisseur['provider']);

        // AC7 — une ligne de réservation n'a pas de retard, et nomme son voyageur.
        $echec = $lignes->firstWhere('type', 'booking_payment');
        $this->assertSame($booking->id, $echec['id']);
        $this->assertNull($echec['days_late']);
        $this->assertSame(['name' => 'Lamine Faye'], $echec['counterparty']);

        // Le total de TOUT l'ensemble, pas de la page.
        $this->assertSame([['currency' => 'XOF', 'count' => 10]], collect($reponse->json('meta.totals'))->map(fn ($t) => ['currency' => $t['currency'], 'count' => $t['count']])->all());
        $this->assertEqualsWithDelta(12_820_000, (float) $reponse->json('meta.totals.0.amount'), 0.001);
        $page = $this->getJson('/api/admin/payments?filter[status]=failed,late&per_page=3')->assertOk();
        $this->assertCount(3, $page->json('data'));
        $this->assertSame(10, $page->json('meta.totals.0.count'));

        // « Sans fournisseur » comme filtre, et les tris de la liste blanche.
        $this->getJson('/api/admin/payments?filter[status]=late&filter[provider]=none')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $sans->id);
        $parMontant = $this->getJson('/api/admin/payments?filter[status]=failed,late&sort=-amount')->assertOk()->json('data');
        $this->assertSame([3_255_000, 2_795_000], [(int) $parMontant[0]['amount'], (int) $parMontant[1]['amount']]);
        $this->getJson('/api/admin/payments?sort=title')->assertStatus(422);
        $this->getJson('/api/admin/payments?filter[status]=late,paid')->assertStatus(422);
        $this->getJson('/api/admin/payments?filter[days]=14')->assertStatus(422);
        $this->getJson('/api/admin/payments?filter[status]=late&filter[days]=7')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.days_late', 5);
    }

    public function test_tck_3042_le_resume_compte_sans_fournisseur_et_ses_totaux(): void
    {
        $this->jeuConnu();
        $this->actingAsRole('super_admin');

        $data = $this->getJson('/api/admin/payments/summary')->assertOk()->json('data');
        // Ablation : retirer la clé `none` (remettre `whereNotNull('p.provider')`) → 8, et rouge.
        $this->assertSame(['failed' => 0, 'late' => 1, 'unmatched' => 0], $data['last_30_days']['none']);
        $this->assertSame(9, array_sum(array_column($data['last_30_days'], 'late')));

        $totaux = $data['totals']['last_30_days'];
        $this->assertSame(9, $totaux['late']['count']);
        $this->assertEqualsWithDelta(12_640_000, (float) $totaux['late']['amount']['XOF'], 0.001);
        $this->assertSame(1, $totaux['failed']['count']);
        $this->assertEqualsWithDelta(180_000, (float) $totaux['failed']['amount']['XOF'], 0.001);
        $this->assertNotNull($totaux['failed']['oldest_at']);
        $this->assertSame(0, $totaux['refund_due']['count']);
        $this->assertSame(['count' => 0, 'latest_at' => null], $totaux['unmatched']);
        // Sept jours : un seul loyer échu depuis moins d'une semaine.
        $this->assertSame(1, $data['totals']['last_7_days']['late']['count']);
    }

    public function test_tck_3042_la_liste_nommee_ne_fait_aucune_requete_par_ligne(): void
    {
        $this->jeuConnu();
        $this->actingAsRole('super_admin');

        $compter = function (int $parPage): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson("/api/admin/payments?filter[status]=failed,late&per_page={$parPage}")->assertOk();
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };

        $this->assertSame($compter(2), $compter(10));
    }

    public function test_tck_3042_un_viewer_ne_lit_ni_la_liste_ni_le_resume(): void
    {
        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->getJson('/api/admin/payments')->assertForbidden();
            $this->getJson('/api/admin/payments/summary')->assertForbidden();
        }
    }
}
