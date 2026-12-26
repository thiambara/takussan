<?php

namespace Tests\Feature\Api;

use App\Contracts\Payments\DisbursementDriverContract;
use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\Capability;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\PayoutMethod;
use App\Models\User;
use App\Services\Dashboard\PortfolioMetrics;
use App\Services\Dashboard\PortfolioScope;
use App\Services\Model\BookingPaymentService;
use App\Services\Model\PayoutService;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\WebhookAuthority;
use App\Services\Payments\PaymentGatewayService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use LogicException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\EncaissementsPlateforme;
use Tests\TestCase;

/**
 * TCK-2151 (P177.01, P205.01, P205.03 ; ADR-0039, amendement du 2026-10-24) — un remboursement
 * d'une pièce déjà reversée au bailleur crée une reprise au net de commission, datée du
 * remboursement, imputée au reversement suivant du même bailleur avec report du reliquat. Le relevé
 * lit un reversement versé par la copie de son pivot ; la reprise y est la seule ligne négative, et
 * le versé du relevé et de l'accueil compte le reversement qui l'impute avant reprise.
 */
class PayoutClawbackTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use EncaissementsPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    /**
     * Le jeu de P177.01 : loyer de 200 000 et charges de 20 000 à 10 %, encaissés par l'agence,
     * reversés (198 000) et versés le 30 septembre.
     *
     * @return array{0: Agency, 1: User, 2: Lease, 3: LeasePayment, 4: LeasePayment, 5: int}
     */
    private function paidOutSeptember(): array
    {
        $this->travelTo('2026-09-30 08:00:00');
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord, 10);
        [$rent, $charges] = $this->septemberOf($lease);
        $this->soldeParLAgence($rent, $agency);
        $this->soldeParLAgence($charges, $agency);
        $id = $this->payout($agency, $landlord, [$rent->id, $charges->id], 198000);
        $this->complete($id, '2026-09-30 09:00:00');

        return [$agency, $landlord, $lease, $rent->refresh(), $charges->refresh(), $id];
    }

    public function test_p177_01_the_paid_out_month_is_unchanged_the_refund_is_one_line_of_its_month_and_the_next_payout_carries_it(): void
    {
        [$agency, $landlord, $lease, $rent, , $september] = $this->paidOutSeptember();

        $this->travelTo('2026-10-10 11:00:00');
        $this->assertSame(1, $this->refundByWebhook($rent, 50_000));

        $clawback = DB::table('payout_clawbacks')->sole();
        $this->assertSame([50000, 10, 5000, 45000], array_map('intval', [
            $clawback->refund_amount, $clawback->commission_rate, $clawback->commission_amount, $clawback->amount,
        ]));
        $this->assertSame($september, (int) $clawback->source_payout_id);
        $this->assertSame('2026-10-10', CarbonImmutable::parse($clawback->refunded_at)->toDateString());

        // Novembre : un loyer neuf de 200 000 donne 180 000 avant reprise, 135 000 partent.
        $this->travelTo('2026-11-20 08:00:00');
        $november = $this->leasePayment($lease, 200_000, LeasePaymentType::Rent, '2026-11-05 10:00:00');
        $next = $this->payout($agency, $landlord, [$november->id], 135000);
        $this->assertEquals(45000, Payout::findOrFail($next)->clawback_amount);
        $this->complete($next, '2026-11-30 09:00:00');

        Sanctum::actingAs($landlord);
        $this->assertSame(['gross' => 220000, 'net' => 198000, 'paid_out' => 198000], $this->totals('2026-09'));
        $this->assertSame(['gross' => 0, 'net' => -45000, 'paid_out' => -45000], $this->totals('2026-10'));
        $this->assertSame(['gross' => 200000, 'net' => 180000, 'paid_out' => 180000], $this->totals('2026-11'));
        $this->assertSame(['gross' => 420000, 'net' => 333000, 'paid_out' => 333000], $this->totals('2026'));

        $october = $this->getJson('/api/owner-statements?period=2026-10')->json('data');
        $this->assertCount(1, $october['lines']['clawbacks']);
        $this->assertEquals(-45000, $october['lines']['clawbacks'][0]['amount']);
        $this->assertSame([], $october['payouts'], 'le constaté reste hors du relevé');

        // L'accueil : la reprise au mois du remboursement, le reversement qui l'impute avant reprise.
        $paidOut = app(PortfolioMetrics::class)->netPaidOutByMonth(
            PortfolioScope::landlord($landlord->id),
            CarbonImmutable::parse('2026-09-01'),
            CarbonImmutable::parse('2026-11-30'),
        );
        $this->assertSame([198000, -45000, 180000], array_map('intval', array_values(array_intersect_key(
            $paidOut['XOF'], array_flip(['2026-09', '2026-10', '2026-11']),
        ))));
    }

    public function test_p177_01_both_pieces_refunded_in_full_the_payout_stays_on_its_month(): void
    {
        [, $landlord, , $rent, $charges] = $this->paidOutSeptember();

        $this->travelTo('2026-10-10 11:00:00');
        $this->refundByWebhook($rent, 200_000);
        $this->refundByWebhook($charges, 20_000);
        $this->assertSame(PaymentStatus::Refunded, $rent->refresh()->status);

        Sanctum::actingAs($landlord);
        $september = $this->getJson('/api/owner-statements?period=2026-09')->assertOk()->json('data');
        $this->assertSame([220000, 198000, 198000], array_map('intval', [
            $september['totals']['gross'], $september['totals']['net'], $september['totals']['paid_out'],
        ]));
        $this->assertCount(1, $september['payouts']);
        $this->assertSame(['gross' => 0, 'net' => -198000, 'paid_out' => -198000], $this->totals('2026-10'));
    }

    public function test_p205_01_a_declared_refund_of_a_paid_out_advance_is_carried_over_two_payouts(): void
    {
        $this->travelTo('2026-09-30 08:00:00');
        $agency = $this->moneyAgency(['commission_rate' => 10]);
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord, 10);
        $booking = Booking::factory()->create(['property_id' => $lease->property_id, 'agency_id' => $agency->id]);
        $advance = BookingPayment::factory()->create([
            'booking_id' => $booking->id, 'amount' => 50_000, 'payment_type' => BookingPaymentType::Advance,
            'status' => PaymentStatus::Paid, 'paid_at' => '2026-09-15 10:00:00', 'currency' => 'XOF',
        ]);
        $first = $this->payout($agency, $landlord, [], 45000, [$advance->id]);
        $this->complete($first, '2026-09-30 09:00:00');

        $this->travelTo('2026-10-10 11:00:00');
        Sanctum::actingAs($this->agencyAgent($agency));
        app(BookingPaymentService::class)->refund($advance, ['refund_amount' => 50_000]);
        $this->assertEquals(45000, DB::table('payout_clawbacks')->sole()->amount);

        // Un net de 18 000 avant reprise : imputé en entier, le reversement naît à zéro.
        $small = $this->leasePayment($lease, 20_000, LeasePaymentType::Rent, '2026-10-05 10:00:00');
        $zero = $this->payout($agency, $landlord, [$small->id], 0);
        $this->assertEquals(18000, Payout::findOrFail($zero)->clawback_amount);
        $this->complete($zero, '2026-10-31 09:00:00');

        // Le reliquat de 27 000 passe au suivant.
        $big = $this->leasePayment($lease, 200_000, LeasePaymentType::Rent, '2026-10-06 10:00:00');
        $last = $this->payout($agency, $landlord, [$big->id], 153000);
        $this->assertEquals(27000, Payout::findOrFail($last)->clawback_amount);
    }

    public function test_p205_01_a_cancelled_payout_gives_its_clawback_back_and_a_never_paid_out_piece_gives_none(): void
    {
        [$agency, $landlord, $lease, $rent] = $this->paidOutSeptember();
        $this->travelTo('2026-10-10 11:00:00');
        $this->refundByWebhook($rent, 50_000);

        $october = $this->leasePayment($lease, 100_000, LeasePaymentType::Rent, '2026-10-05 10:00:00');
        $cancelled = $this->payout($agency, $landlord, [$october->id], 45000);
        app(PayoutService::class)->cancel(Payout::findOrFail($cancelled));
        $this->assertSame(0, DB::table('payout_clawback_imputations')->count());

        $again = $this->payout($agency, $landlord, [$october->id], 45000);
        $this->assertEquals(45000, Payout::findOrFail($again)->clawback_amount);

        // Témoin : un loyer jamais reversé, remboursé, ne crée aucune reprise.
        $loose = $this->leasePayment($lease, 100_000, LeasePaymentType::Rent, '2026-10-07 10:00:00');
        $this->soldeParLAgence($loose, $agency);
        $this->refundByWebhook($loose, 100_000);
        $this->assertSame(1, DB::table('payout_clawbacks')->count());
    }

    /**
     * P281.01 (TCK-3473 ; ADR-0039, amendement du 2026-12-24, point 2) — la préparation annonce ce que la création
     * écrit : même reprise, même net, même besoin d'approbation. Avant, elle taisait la reprise et annonçait une
     * approbation qui n'arrivait pas.
     */
    #[DataProvider('reprises')]
    public function test_the_preparation_announces_the_clawback_the_net_and_the_approval_of_the_creation(
        int $rentRefunded, int $chargesRefunded, int $clawback, int $net, bool $approval,
    ): void {
        [$agency, $landlord, $lease, $rent, $charges] = $this->paidOutSeptember();
        $agency->forceFill(['payout_approval_threshold' => 100_000])->save();
        $this->travelTo('2026-10-10 11:00:00');
        foreach ([[$rent, $rentRefunded], [$charges, $chargesRefunded]] as [$payment, $amount]) {
            if ($amount > 0) {
                $this->refundByWebhook($payment, $amount);
            }
        }
        $this->travelTo('2026-11-20 08:00:00');
        $november = $this->leasePayment($lease, 200_000, LeasePaymentType::Rent, '2026-11-05 10:00:00');
        Sanctum::actingAs($this->agencyAgent($agency));

        $prepared = $this->getJson("/api/payouts/preparation?landlord_id={$landlord->id}&period_start=2026-11-01&period_end=2026-11-30")->assertOk();
        $created = $this->postJson('/api/payouts', ['landlord_id' => $landlord->id, 'lease_payment_ids' => [$november->id]])->assertCreated();

        $this->assertEquals([$clawback, $net, $approval], [
            $prepared->json('data.totals.clawback'), $prepared->json('data.totals.net'), $prepared->json('data.requires_approval'),
        ]);
        $this->assertEquals([$clawback > 0 ? $clawback : null, $net, $approval], [
            $created->json('data.clawback_amount'), $created->json('data.net_amount'), $created->json('data.status') === 'awaiting_approval',
        ]);
    }

    /** @return array<string, array{int, int, int, int, bool}> */
    public static function reprises(): array
    {
        return [
            'sans reprise' => [0, 0, 0, 180_000, true],
            'reprise partielle' => [120_000, 0, 108_000, 72_000, false],
            'reprise totale' => [200_000, 20_000, 180_000, 0, false],
        ];
    }

    /**
     * P346.01 (TCK-4006 ; ADR-0039, amendement du 2026-10-24, point 7) — un remboursement qui rend la pénalité et le
     * loyer donne une reprise par part, chacune jugée sur ce que le bailleur a reçu de CETTE part.
     *
     * @param  list<array{string, int, int}>  $expected  part, base rendue, net repris
     */
    #[DataProvider('penalitesRendues')]
    public function test_each_part_of_a_refund_is_clawed_back_on_what_the_landlord_received_of_it(
        int $lateFee, bool $feePaidOut, int $refund, array $expected,
    ): void {
        [$agency, $landlord, , $rent] = $this->rentWithLateFee($lateFee);
        Sanctum::actingAs($this->agencyAgent($agency));
        $id = (int) $this->postJson('/api/payouts', array_filter([
            'landlord_id' => $landlord->id,
            'lease_payment_ids' => [$rent->id],
            'late_fee_lease_payment_ids' => $feePaidOut ? [$rent->id] : [],
        ]))->assertCreated()->json('data.id');
        $this->complete($id, '2026-09-30 09:00:00');

        $this->travelTo('2026-10-10 11:00:00');
        $this->refundByWebhook($rent, $refund);

        $this->assertSame($expected, DB::table('payout_clawbacks')->orderBy('part', 'desc')->get()
            ->map(fn (object $row): array => [$row->part, (int) $row->refund_amount, (int) $row->amount])->all());
    }

    /** @return array<string, array{int, bool, int, list<array{string, int, int}>}> */
    public static function penalitesRendues(): array
    {
        return [
            'pénalité jamais reversée' => [7_500, false, 7_500, []],
            'pénalité jamais reversée, loyer entamé' => [7_500, false, 57_500, [['payment', 50_000, 45_000]]],
            'loyer et pénalité reversés, tout rendu' => [7_500, true, 157_500, [['payment', 150_000, 135_000], ['late_fee', 7_500, 6_750]]],
            'pénalité reversée, elle seule rendue' => [7_500, true, 7_500, [['late_fee', 7_500, 6_750]]],
            'loyer sans pénalité' => [0, false, 150_000, [['payment', 150_000, 135_000]]],
        ];
    }

    /**
     * Un loyer de 150 000 à 10 % et sa pénalité, réglés le 15 septembre par le même checkout chez l'agence.
     *
     * @return array{0: Agency, 1: User, 2: Lease, 3: LeasePayment}
     */
    private function rentWithLateFee(int $lateFee): array
    {
        $this->travelTo('2026-09-30 08:00:00');
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord, 10);
        $rent = $this->leasePayment($lease, 150_000, LeasePaymentType::Rent, '2026-09-15 10:00:00');
        if ($lateFee > 0) {
            $rent->forceFill(['late_fee_amount' => $lateFee, 'late_fee_applied_at' => '2026-09-08 00:00:00', 'late_fee_paid_at' => '2026-09-15 10:00:00'])->save();
        }
        $this->soldePar($rent, Integration::factory()->create(['provider' => 'wave', 'agency_id' => $agency->id]), $lateFee);

        return [$agency, $landlord, $lease, $rent];
    }

    /**
     * P346.02 (TCK-4008 ; ADR-0039, amendement du 2026-10-24, point 2.6) — le reversement que la reprise ramène à
     * zéro : l'approbation ne fige aucune destination, le paiement n'en demande aucune, ni moyen, ni référence, et
     * n'appelle pas le fournisseur. Ce qui est envoyé quand même ne s'enregistre pas.
     */
    #[DataProvider('corpsDUnNetNul')]
    public function test_a_payout_brought_to_zero_is_settled_without_method_destination_nor_disbursement(bool $sentAnyway): void
    {
        $this->app->instance(DisbursementDriverContract::class, new class implements DisbursementDriverContract
        {
            public function disburse(Payout $payout, ?PayoutMethod $destination, ?string $reference): array
            {
                throw new LogicException('aucun argent ne part');
            }

            public function name(): string
            {
                return 'refus';
            }
        });
        [$agency, $landlord, $lease, $rent] = $this->paidOutSeptember();
        $agency->forceFill(['payout_approval_threshold' => 0])->save();
        $this->refundByWebhook($rent, 150_000);
        // Une destination citée que personne n'a vérifiée : un net positif la refuserait.
        $destination = PayoutMethod::factory()->create(['user_id' => $landlord->id]);
        $small = $this->leasePayment($lease, 20_000, LeasePaymentType::Rent, '2026-09-20 10:00:00');
        Sanctum::actingAs($this->agencyAgent($agency));
        $id = (int) $this->postJson('/api/payouts', [
            'landlord_id' => $landlord->id, 'lease_payment_ids' => [$small->id], 'payment_method' => 'wave', 'payout_method_id' => $destination->id,
        ])->assertCreated()->assertJsonPath('data.net_amount', 0)->json('data.id');

        $this->actingWithStepUp($this->agencyAdmin($agency));
        $this->postJson("/api/payouts/{$id}/approve", $sentAnyway ? ['payout_method_id' => $destination->id] : [])
            ->assertOk()->assertJsonPath('data.payout_method_id', null)->assertJsonPath('data.approved_destination_masked', null);
        $this->actingWithStepUp($this->agencyAdmin($agency));
        $this->postJson("/api/payouts/{$id}/mark-processed", $sentAnyway
            ? ['payment_method' => 'wave', 'transaction_id' => 'W-1', 'payout_method_id' => $destination->id]
            : [])->assertOk()->assertJsonPath('data.status', 'completed');

        $payout = Payout::findOrFail($id);
        $this->assertSame([null, null, null, null], [$payout->payment_method, $payout->transaction_id, $payout->payout_method_id, $payout->metadata['destination_masked'] ?? null]);
        $this->assertNotNull($payout->processed_at);
    }

    /** @return array<string, array{bool}> */
    public static function corpsDUnNetNul(): array
    {
        return ['corps vide' => [false], 'moyen, référence et destination envoyés quand même' => [true]];
    }

    /** P346.02 — témoin : un net positif exige toujours son moyen et sa référence. */
    public function test_a_positive_net_still_requires_its_method_and_reference(): void
    {
        [$agency, $landlord, $lease] = $this->paidOutSeptember();
        $rent = $this->leasePayment($lease, 20_000, LeasePaymentType::Rent, '2026-09-20 10:00:00');
        $id = $this->payout($agency, $landlord, [$rent->id], 18_000);

        $this->actingWithStepUp($this->agencyAdmin($agency));
        $this->postJson("/api/payouts/{$id}/mark-processed")->assertStatus(422)->assertJsonValidationErrors(['payment_method', 'transaction_id']);
    }

    /**
     * P346.03 (TCK-4010 ; ADR-0039, amendement du 2026-10-24, point 4) — les documents remis au bailleur portent la
     * reprise de leur mois, et leurs lignes font leur total ; un mois sans reprise n'en dit rien.
     */
    public function test_the_statement_documents_show_the_clawback_and_add_up_to_their_total(): void
    {
        [, $landlord, $lease, $rent] = $this->paidOutSeptember();
        $this->travelTo('2026-10-20 11:00:00');
        $this->leasePayment($lease, 20_000, LeasePaymentType::Rent, '2026-10-05 10:00:00');
        $this->refundByWebhook($rent, 150_000);
        Sanctum::actingAs($landlord);

        foreach (['2026-09' => 198_000, '2026-10' => 18_000 - 135_000] as $period => $net) {
            $rows = array_map(
                fn (string $line): array => str_getcsv($line, ';'),
                array_values(array_filter(explode("\n", $this->get("/api/owner-statements/csv?period={$period}")->assertOk()->streamedContent()))),
            );
            $of = fn (string ...$types): Collection => collect($rows)->filter(fn (array $row): bool => in_array($row[0], $types, true))->values();
            $lines = $of('lease_payments', 'booking_payments', 'late_fees', 'service_provider_bills', 'clawbacks');
            $this->assertEquals($net, $of('totals')->first()[4]);
            $this->assertEquals($net, $lines->sum(fn (array $row): float => (float) $row[4] - (float) $row[5]), $period);
            $this->assertEquals($period === '2026-10' ? [['clawbacks', '', '', '2026-10-20T11:00:00+00:00', '-150000', '-15000']] : [], $of('clawbacks')->all());

            $this->get("/api/owner-statements/pdf?period={$period}")->assertOk()->assertHeader('Content-Type', 'application/pdf');
            $statement = $this->getJson("/api/owner-statements?period={$period}")->json('data');
            app()->setLocale('fr'); // la requête vient de poser la sienne
            $text = preg_replace('/\s+/u', ' ', strip_tags(html_entity_decode(view('pdf.statements.owner', [
                'title' => 'Relevé', 'document_label' => 'Relevé', 'agency' => $lease->agency,
                'statement' => $statement,
            ])->render())));
            if ($period === '2026-10') {
                // Entre les biens et le total : date, remboursement, commission rendue, net repris.
                $this->assertMatchesRegularExpression('/18 000 F CFA Reprise Remboursement Commission rendue Net repris 20\/10\/2026 -150 000 F CFA -15 000 F CFA -135 000 F CFA Total 20 000 F CFA/', $text);
            } else {
                $this->assertStringNotContainsString('Reprise', $text);
                $this->assertStringNotContainsString('Net repris', $text);
            }
        }
    }

    /**
     * P346.04 (TCK-4012 ; ADR-0039, amendement du 2026-10-24, point 2.9) — une dette sans pièce qui l'absorbe se lit à
     * la préparation et dans la liste de l'agence ; soldée à la main, avec sa note, elle n'est plus ni due ni imputée.
     */
    public function test_a_clawback_no_payout_absorbs_is_read_then_settled_by_hand(): void
    {
        [$agency, $landlord, $lease, $id] = $this->owedClawback();
        $agent = $this->agencyAgent($agency);
        Sanctum::actingAs($agent);

        $preparation = $this->octoberPreparation($landlord)->assertOk();
        $this->assertEquals([135_000, 0], [$preparation->json('data.clawback_outstanding'), $preparation->json('data.totals.clawback')]);
        $this->getJson('/api/payout-clawbacks')->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.id', $id)
            ->assertJsonPath('data.0.landlord_id', $landlord->id)
            ->assertJsonPath('data.0.landlord_name', $landlord->full_name)
            ->assertJsonPath('data.0.lease_reference', $lease->reference_number)
            ->assertJsonPath('data.0.property_title', $lease->property->title)
            ->assertJsonPath('data.0.refunded_at', '2026-10-20T11:00:00+00:00')
            ->assertJsonPath('data.0.amount', 135_000)
            ->assertJsonPath('data.0.remaining', 135_000)
            ->assertJsonPath('data.0.held_by_payout', false)
            ->assertJsonPath('data.0.abilities.settle', true);

        // Une première tranche passe par un reversement versé : seul le reste se solde à la main.
        $carried = $this->leasePayment($lease, 100_000, LeasePaymentType::Rent, '2026-10-21 10:00:00');
        $this->complete($this->payout($agency, $landlord, [$carried->id], 0), '2026-10-22 09:00:00');
        Sanctum::actingAs($agent);
        $this->getJson('/api/payout-clawbacks')->assertJsonPath('data.0.amount', 135_000)->assertJsonPath('data.0.remaining', 45_000);

        $this->postJson("/api/payout-clawbacks/{$id}/settle", ['note' => '  '])->assertUnprocessable()->assertJsonValidationErrors('note');
        $this->postJson("/api/payout-clawbacks/{$id}/settle", ['note' => 'Virement du 25 octobre, réf. VIR-12'])->assertOk()
            ->assertJsonPath('data.id', $id)->assertJsonPath('data.settled_amount', 45_000);

        $row = DB::table('payout_clawbacks')->find($id);
        $this->assertEquals([45_000, $agent->id, 'Virement du 25 octobre, réf. VIR-12'], [$row->settled_amount, $row->settled_by_id, $row->settlement_note]);
        $this->assertNotNull($row->settled_at);
        $this->assertDatabaseHas('activity_log', ['event' => 'payout_clawback_settled', 'causer_id' => $agent->id, 'subject_id' => $row->source_payout_id]);

        $this->getJson('/api/payout-clawbacks')->assertJsonPath('meta.total', 0);
        $this->assertEquals(0, $this->octoberPreparation($landlord)->json('data.clawback_outstanding'));
        $this->postJson("/api/payout-clawbacks/{$id}/settle", ['note' => 'Encore'])->assertUnprocessable()->assertJsonPath('code', 'payout.clawback_not_due');
        $this->payout($agency, $landlord, [$this->leasePayment($lease, 100_000, LeasePaymentType::Rent, '2026-10-26 10:00:00')->id], 90_000);
    }

    /** Point 2.9, « Refus » : annuler le reversement qui la porte rouvrirait une reprise déjà soldée. */
    public function test_a_clawback_held_by_an_unfinished_payout_is_not_settled_until_that_payout_gives_it_back(): void
    {
        [$agency, $landlord, $lease, $id] = $this->owedClawback();
        $payout = $this->payout($agency, $landlord, [$this->leasePayment($lease, 100_000, LeasePaymentType::Rent, '2026-10-21 10:00:00')->id], 0);

        $this->getJson('/api/payout-clawbacks')->assertJsonPath('data.0.remaining', 45_000)
            ->assertJsonPath('data.0.held_by_payout', true)->assertJsonPath('data.0.abilities.settle', false);
        $this->postJson("/api/payout-clawbacks/{$id}/settle", ['note' => 'Reçu'])->assertUnprocessable()->assertJsonPath('code', 'payout.clawback_held');
        $this->assertNull(DB::table('payout_clawbacks')->find($id)->settled_at);

        app(PayoutService::class)->cancel(Payout::query()->findOrFail($payout), $this->agencyAgent($agency));
        $this->postJson("/api/payout-clawbacks/{$id}/settle", ['note' => 'Reçu'])->assertOk()->assertJsonPath('data.settled_amount', 135_000);
    }

    /** Sans la capacité, d'une autre agence, ou pour sa propre dette : rien ne se lit ni ne se solde. */
    public function test_only_the_staff_who_prepares_payouts_reads_and_settles_the_clawbacks_of_its_agency(): void
    {
        [$agency, $landlord, , $id] = $this->owedClawback();
        $settle = fn () => $this->postJson("/api/payout-clawbacks/{$id}/settle", ['note' => 'Reçu']);

        foreach ([$this->agentWithout($agency, Capability::PayoutsCreate), $landlord, $this->ownerWith($agency, Capability::PayoutsCreate)] as $refused) {
            Sanctum::actingAs($refused);
            $this->getJson('/api/payout-clawbacks')->assertForbidden();
            $settle()->assertForbidden();
        }

        Sanctum::actingAs($this->agencyAgent($this->moneyAgency()));
        $this->getJson('/api/payout-clawbacks')->assertOk()->assertJsonPath('meta.total', 0);
        $settle()->assertNotFound();

        $both = $this->agencyAgentAndOwner($agency);
        DB::table('payout_clawbacks')->where('id', $id)->update(['landlord_id' => $both->id]);
        Sanctum::actingAs($both);
        $this->getJson('/api/payout-clawbacks')->assertJsonPath('data.0.abilities.settle', false);
        $settle()->assertForbidden();

        $this->assertNull(DB::table('payout_clawbacks')->find($id)->settled_at);
    }

    /**
     * P346.05 (TCK-4014 ; ADR-0039, amendement du 2026-10-24, point 2.8) — la reprise s'annonce une fois, à son net : à
     * qui prépare les reversements, et au bailleur, où elle remplace l'avis du loyer remboursé. Le webhook rejoué n'en
     * écrit pas une seconde, et n'avertit donc personne.
     */
    public function test_a_clawback_is_told_once_to_the_agency_and_to_the_landlord_at_its_net(): void
    {
        [$agency, $landlord, $lease, $rent] = $this->paidOutSeptember();
        $tenant = User::factory()->create();
        $lease->tenant->update(['user_id' => $tenant->id]);
        AppNotification::query()->delete();
        $agent = $this->agencyAgent($agency);
        $deprived = $this->agentWithout($agency, Capability::PayoutsCreate);
        $stranger = $this->agencyAgent($this->moneyAgency());

        $this->refundByWebhook($rent, 150_000);
        $this->refundByWebhook($rent, 150_000);

        $net = ['amount' => '135000.00', 'currency' => 'XOF'];
        $title = $lease->property->title;
        $toAgent = AppNotification::query()->where('user_id', $agent->id)->sole();
        $this->assertSame(NotificationCode::PayoutClawbackRecorded->value, $toAgent->code);
        $this->assertEquals(['amount' => $net, 'property' => $title, 'landlord' => $landlord->full_name], $toAgent->params);
        $toLandlord = AppNotification::query()->where('user_id', $landlord->id)->sole();
        $this->assertSame(NotificationCode::PayoutClawbackRecordedLandlord->value, $toLandlord->code);
        $this->assertEquals(['amount' => $net, 'property' => $title], $toLandlord->params);
        $toTenant = AppNotification::query()->where('user_id', $tenant->id)->sole();
        $this->assertSame(NotificationCode::LeasePaymentRefunded->value, $toTenant->code);
        $this->assertEquals(['amount' => '150000.00', 'currency' => 'XOF'], $toTenant->params['amount']);
        $this->assertFalse(AppNotification::query()->whereIn('user_id', [$deprived->id, $stranger->id])->exists());
    }

    /** L'acompte remboursé à la main passe par le même avis, et une pièce jamais reversée n'en donne aucun. */
    public function test_a_declared_refund_tells_its_clawback_and_a_piece_never_paid_out_tells_none(): void
    {
        [$agency, $landlord, $lease] = $this->paidOutSeptember();
        $booking = Booking::factory()->create(['property_id' => $lease->property_id, 'agency_id' => $agency->id]);
        $advance = BookingPayment::factory()->create([
            'booking_id' => $booking->id, 'amount' => 100_000, 'status' => PaymentStatus::Paid,
            'payment_type' => BookingPaymentType::Deposit, 'paid_at' => '2026-09-20 10:00:00',
        ]);
        $id = $this->payout($agency, $landlord, [], 92_000, [$advance->id]);
        $this->complete($id, '2026-09-30 10:00:00');
        AppNotification::query()->delete();
        $unpaid = $this->leasePayment($lease, 80_000, LeasePaymentType::Rent, '2026-10-05 10:00:00');
        $this->soldeParLAgence($unpaid, $agency);

        $this->refundByWebhook($unpaid, 80_000);
        $clawbacks = AppNotification::query()->whereIn('code', [NotificationCode::PayoutClawbackRecorded->value, NotificationCode::PayoutClawbackRecordedLandlord->value]);
        $this->assertSame(0, (clone $clawbacks)->count());
        $this->assertSame(1, AppNotification::query()->where('user_id', $landlord->id)->where('code', NotificationCode::LeasePaymentRefundedLandlord->value)->count());

        app(BookingPaymentService::class)->refund($advance->refresh(), ['refund_amount' => 50_000]);
        $this->assertSame('46000.00', (clone $clawbacks)->where('user_id', $landlord->id)->sole()->params['amount']['amount']);
    }

    /** P346.06 (TCK-4016) — l'export porte la reprise : sans elle, brut moins commission moins frais n'y donne pas le net. */
    public function test_the_payouts_export_carries_the_clawback_and_its_columns_add_up_to_the_net(): void
    {
        [$agency, $landlord, $lease] = $this->owedClawback();
        $this->payout($agency, $landlord, [$this->leasePayment($lease, 200_000, LeasePaymentType::Rent, '2026-10-21 10:00:00')->id], 45_000);
        Sanctum::actingAs($this->agencyAdmin($agency));

        $lines = array_map(fn (string $line): array => str_getcsv($line), array_filter(explode("\n", $this->get('/api/export/payouts?format=csv')->assertOk()->streamedContent())));
        $header = array_map(fn (string $c): string => trim($c, "\u{FEFF}\r"), array_shift($lines));
        $this->assertSame(array_search('fees_amount', $header, true) + 1, array_search('clawback_amount', $header, true));

        $rows = collect($lines)->map(fn (array $line): array => array_combine($header, $line));
        // Septembre, le remboursement constaté, et le reversement d'octobre qui impute la reprise.
        $this->assertEquals([0, 0, 135_000], $rows->map(fn (array $r): float => (float) $r['clawback_amount'])->sort()->values()->all());
        foreach ($rows as $r) {
            $this->assertEquals($r['net_amount'], $r['gross_amount'] - $r['commission_amount'] - $r['fees_amount'] - $r['clawback_amount']);
        }
    }

    /** @return array{0: Agency, 1: User, 2: Lease, 3: int} une reprise de 135 000, sans pièce neuve à reverser */
    private function owedClawback(): array
    {
        [$agency, $landlord, $lease, $rent] = $this->paidOutSeptember();
        $this->travelTo('2026-10-20 11:00:00');
        $this->refundByWebhook($rent, 150_000);

        return [$agency, $landlord, $lease, (int) DB::table('payout_clawbacks')->value('id')];
    }

    private function octoberPreparation(User $landlord): TestResponse
    {
        return $this->getJson("/api/payouts/preparation?landlord_id={$landlord->id}&period_start=2026-10-01&period_end=2026-10-31");
    }

    /** @param  list<int>  $leaseIds  @param  list<int>  $bookingIds */
    private function payout(Agency $agency, User $landlord, array $leaseIds, int $net, array $bookingIds = []): int
    {
        Sanctum::actingAs($this->agencyAgent($agency));

        return (int) $this->postJson('/api/payouts', array_filter([
            'landlord_id' => $landlord->id,
            'lease_payment_ids' => $leaseIds,
            'booking_payment_ids' => $bookingIds,
        ]))->assertCreated()->assertJsonPath('data.net_amount', $net)->json('data.id');
    }

    private function complete(int $id, string $at): void
    {
        Payout::query()->whereKey($id)->update(['status' => 'completed', 'processed_at' => $at]);
    }

    /** @return array{gross: int, net: int, paid_out: int} */
    private function totals(string $period): array
    {
        $totals = $this->getJson("/api/owner-statements?period={$period}")->assertOk()->json('data.totals');

        return ['gross' => (int) $totals['gross'], 'net' => (int) $totals['net'], 'paid_out' => (int) $totals['paid_out']];
    }

    private function refundByWebhook(Model $payment, int $amount): int
    {
        $payment->refresh();
        $integration = Integration::query()->findOrFail($payment->metadata['gateway']['integration_id']);

        return app(PaymentGatewayService::class)->applyEventToMatchingPayment(new PaymentEvent(
            'wave',
            PaymentEvent::TYPE_REFUNDED,
            $payment->metadata['gateway']['settled_by'],
            ['amount' => (string) $amount, 'currency' => 'XOF'],
            WebhookAuthority::of($integration),
        ));
    }
}
