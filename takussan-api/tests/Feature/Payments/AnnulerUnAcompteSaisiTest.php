<?php

namespace Tests\Feature\Payments;

use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\BankStatementLine;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Payout;
use App\Models\User;
use App\Services\Payout\OwnerStatementService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * P349.06 (TCK-4029 ; ADR-0158, points 1 à 5) — un acompte saisi par erreur s'annule sans passer par un remboursement :
 * aucun argent n'est sorti, donc ni reversement constaté, ni avis de remboursement.
 */
class AnnulerUnAcompteSaisiTest extends ApiTestCase
{
    use RefreshDatabase, SceneDePaiementEnLigne;

    private const MOTIF = '100 000 F saisis au lieu de 10 000 F.';

    private Booking $sejour;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-10 10:00:00');
        $this->monterLaScene();
        $this->agency->forceFill(['commission_rate' => 10, 'is_verified' => true])->save();
        $this->sejour = Booking::factory()->create([
            'property_id' => $this->property->id, 'customer_id' => $this->customer->id, 'agency_id' => $this->agency->id,
            'created_by_id' => $this->agent->id, 'currency' => 'XOF', 'total_amount' => 200_000, 'deposit_amount' => 10_000,
            'status' => BookingStatus::Confirmed, 'confirmed_at' => now(),
        ]);
    }

    private function saisir(?User $par = null, int $montant = 100_000): BookingPayment
    {
        return BookingPayment::query()->findOrFail($this->actingAsApi($par ?? $this->agent)->postJson("/api/bookings/{$this->sejour->id}/payments", [
            'amount' => $montant, 'payment_type' => 'deposit', 'payment_method' => 'cash', 'transaction_id' => 'REC-1',
        ])->assertCreated()->json('data.id'));
    }

    private function annuler(BookingPayment $acompte, ?User $par = null, array $corps = ['reason' => self::MOTIF])
    {
        return $this->actingAsApi($par ?? $this->admin)->postJson("/api/booking-payments/{$acompte->id}/annul", $corps);
    }

    /** @return array<string, mixed> la réservation que lit `$lecteur` */
    private function fiche(User $lecteur): array
    {
        return $this->actingAsApi($lecteur)->getJson("/api/bookings/{$this->sejour->id}")->assertOk()->json('data');
    }

    public function test_l_auteur_corrige_sa_saisie_du_jour_sans_reversement_ni_avis(): void
    {
        $acompte = $this->saisir();
        $this->assertTrue($this->fiche($this->agent)['booking_payments'][0]['abilities']['annul']);
        $this->assertFalse($this->fiche($this->client)['booking_payments'][0]['abilities']['annul']);
        $this->travelTo('2026-12-10 23:59:00');

        $this->annuler($acompte, $this->agent)->assertOk()->assertJsonPath('data.status', 'cancelled')->assertJsonPath('data.refund_amount', null);

        $this->assertSame(0, Payout::query()->count());
        $this->assertSame(0, AppNotification::query()->where('code', 'like', 'booking_payment.%')->count());
        $this->assertSame(BookingStatus::Confirmed, $this->sejour->refresh()->status);
        $this->assertNull($this->fiche($this->agent)['refund_status']);
        $this->getJson("/api/booking-payments/{$acompte->id}/receipt")->assertStatus(422);
        // Le reste dû compte de nouveau tout le séjour.
        $this->saisir(montant: 200_000);

        $journal = Activity::query()->where('event', 'booking_payment_annulled')->sole();
        $this->assertSame([$this->agent->id, $acompte->id], [(int) $journal->causer_id, (int) $journal->subject_id]);
        $this->assertEquals(
            ['reason' => self::MOTIF, 'amount' => 100_000, 'payment_method' => 'cash', 'transaction_id' => 'REC-1', 'recorded_by_id' => $this->agent->id],
            collect($journal->properties)->only(['reason', 'amount', 'payment_method', 'transaction_id', 'recorded_by_id'])->all(),
        );
    }

    public function test_le_lendemain_l_auteur_ne_peut_plus_et_l_administrateur_le_peut(): void
    {
        $acompte = $this->saisir();
        $autreAgent = $this->agencyAgent($this->agency);
        foreach ([$autreAgent, $this->client, $this->landlord, $this->agencyAdmin(Agency::factory()->create())] as $refuse) {
            $this->annuler($acompte, $refuse, [])->assertForbidden();
        }
        $this->travelTo('2026-12-11 00:01:00');
        $this->annuler($acompte, $this->agent)->assertForbidden();
        $this->assertFalse($this->fiche($this->agent)['booking_payments'][0]['abilities']['annul']);

        $this->annuler($acompte, corps: ['reason' => ''])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->annuler($acompte)->assertOk();
        $this->annuler($acompte)->assertStatus(422)->assertJsonPath('code', 'booking_payment.annul_not_paid');
    }

    public function test_rembourse_meme_en_partie_rapproche_ou_regle_en_ligne_il_ne_s_annule_pas(): void
    {
        $acompte = $this->saisir();
        $ligne = BankStatementLine::factory()->suggested(BookingPayment::class, $acompte->id)->create();
        foreach ([
            'booking_payment.annul_refunded' => ['refund_amount' => 1_000],
            'booking_payment.annul_reconciled' => ['bank_reconciled_at' => now()],
            'booking_payment.annul_settled_online' => ['metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => 'TX', 'settled_by' => 'TX']]],
        ] as $code => $etat) {
            BookingPayment::query()->findOrFail($acompte->id)->forceFill($etat)->saveQuietly();
            $this->annuler($acompte)->assertStatus(422)->assertJsonPath('code', $code);
            BookingPayment::query()->findOrFail($acompte->id)->forceFill(array_map(fn () => null, $etat))->saveQuietly();
        }
        $this->assertSame($acompte->id, (int) $ligne->fresh()->matched_payment_id);
        $this->annuler($acompte)->assertOk();
        $this->assertNull($ligne->fresh()->matched_payment_id);
    }

    public function test_verse_au_bailleur_sa_part_se_reprend_et_le_mois_verse_ne_change_pas(): void
    {
        $acompte = $this->saisir();
        $reversement = Payout::query()->findOrFail($this->actingAsApi($this->agent)->postJson('/api/payouts', [
            'landlord_id' => $this->landlord->id, 'booking_payment_ids' => [$acompte->id],
        ])->assertCreated()->assertJsonPath('data.net_amount', 90_000)->json('data.id'));
        $refus = $this->annuler($acompte)->assertStatus(422)->assertJsonPath('code', 'booking_payment.annul_in_payout');
        $this->assertStringContainsString($reversement->reference_number, $refus->json('message'));

        Payout::query()->whereKey($reversement->id)->update(['status' => PayoutStatus::Completed->value, 'processed_at' => now()]);
        $releve = fn (string $mois): array => collect(app(OwnerStatementService::class)->statement($this->agency->refresh(), $this->landlord, $mois)['totals'])
            ->only(['gross', 'net', 'paid_out'])->map(fn ($v) => (int) $v)->all();
        $avant = $releve('2026-12');

        $this->travelTo('2027-01-05 10:00:00');
        $this->annuler($acompte)->assertOk();
        $reprise = DB::table('payout_clawbacks')->sole();
        $this->assertSame(0, AppNotification::query()->where('code', 'like', 'payout.clawback%')->count(), 'aucun argent n’a été rendu au payeur');
        $this->assertSame([100_000, 10_000, 90_000, $reversement->id], [(int) $reprise->refund_amount, (int) $reprise->commission_amount, (int) $reprise->amount, (int) $reprise->source_payout_id]);
        $this->assertSame($avant, $releve('2026-12'));
        $this->assertSame(1, Payout::query()->count());
    }

    public function test_un_vrai_remboursement_garde_son_reversement_constate_et_ses_avis(): void
    {
        $acompte = $this->saisir();
        $this->actingAsApi($this->admin)->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => 90_000])->assertOk();
        $this->assertSame(PaymentStatus::Paid, $acompte->refresh()->status);
        $this->assertSame(1, Payout::query()->count());
        $this->assertSame(1, AppNotification::query()->where('code', 'booking_payment.refunded')->count());
        $this->annuler($acompte)->assertStatus(422)->assertJsonPath('code', 'booking_payment.annul_refunded');
    }
}
