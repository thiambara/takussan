<?php

namespace Tests\Feature\Payments;

use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentMethod;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\User;
use App\Services\Invoice\OverdueReminderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * P349.05 (TCK-4027 ; ADR-0158, points 3 à 6 et 8) — « Marquer payée » garde la date et le moyen saisis ; une facture notée
 * payée par erreur se remet à payer, sous son numéro.
 */
class RemettreUneFactureAPayerTest extends ApiTestCase
{
    use RefreshDatabase, SceneDePaiementEnLigne;

    private const MOTIF = 'Virement d’un autre client.';

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->monterLaScene();
        $this->travelTo('2026-12-20 10:00:00');
    }

    private function payer(Invoice $facture, array $corps = ['payment_method' => 'bank_transfer', 'paid_at' => '2026-12-15'], ?User $par = null)
    {
        return $this->actingAsApi($par ?? $this->agent)->postJson("/api/invoices/{$facture->id}/mark-paid", $corps);
    }

    private function remettre(Invoice $facture, ?User $par = null, array $corps = ['reason' => self::MOTIF])
    {
        return $this->actingAsApi($par ?? $this->admin)->postJson("/api/invoices/{$facture->id}/reopen", $corps);
    }

    public function test_la_date_et_le_moyen_saisis_sont_gardes_et_une_date_a_venir_est_refusee(): void
    {
        $facture = $this->facture();
        $this->payer($facture, ['paid_at' => '2026-12-21'])->assertStatus(422)->assertJsonValidationErrors('paid_at');
        $this->payer($facture, ['payment_method' => 'troc'])->assertStatus(422)->assertJsonValidationErrors('payment_method');
        $this->payer($facture)->assertOk()->assertJsonPath('data.paid_at', '2026-12-15T00:00:00+00:00')->assertJsonPath('data.abilities.reopen', false);
        $this->assertSame(PaymentMethod::BankTransfer->value, $facture->refresh()->getRawOriginal('payment_method'));
    }

    public function test_un_brouillon_paye_par_erreur_garde_son_numero_et_devient_une_facture_emise(): void
    {
        $facture = $this->facture(['status' => InvoiceStatus::Draft, 'due_date' => '2026-12-17', 'metadata' => null, 'transaction_id' => null]);
        $numero = $this->payer($facture)->assertOk()->json('data.reference_number');
        foreach (['send', 'cancel'] as $geste) {
            $this->actingAsApi($this->admin)->postJson("/api/invoices/{$facture->id}/{$geste}")->assertStatus(422);
        }

        $this->remettre($facture)
            ->assertOk()
            ->assertJsonPath('data.status', 'sent')
            ->assertJsonPath('data.reference_number', $numero)
            ->assertJsonPath('data.paid_at', null)
            ->assertJsonPath('data.abilities.mark_paid', true)
            ->assertJsonPath('data.abilities.cancel', true)
            ->assertJsonPath('data.abilities.reopen', false);
        $facture->refresh();
        $this->assertNull($facture->payment_method);
        $this->assertArrayHasKey('issued', $facture->metadata);

        $journal = Activity::query()->where('event', 'invoice_reopened')->sole();
        $this->assertSame($this->admin->id, (int) $journal->causer_id);
        $this->assertEquals(
            ['reason' => self::MOTIF, 'amount' => 50_000, 'payment_method' => 'bank_transfer', 'recorded_by_id' => $this->agent->id],
            collect($journal->properties)->only(['reason', 'amount', 'payment_method', 'recorded_by_id'])->all(),
        );
        $this->assertStringStartsWith('2026-12-15', $journal->properties['paid_at']);

        // La relance repart, le client peut payer en ligne, et l'agence l'annule par un avoir.
        $this->assertTrue(app(OverdueReminderService::class)->processOne($facture, [3], now()));
        $this->actingAsApi($this->client)->getJson("/api/invoices/{$facture->id}")->assertJsonPath('data.abilities.pay', true);
        $this->actingAsApi($this->admin)->postJson("/api/invoices/{$facture->id}/cancel")->assertOk();
        $this->assertSame(1, $facture->creditNotes()->count());
    }

    public function test_une_facture_deja_relancee_revient_en_retard_et_se_paie_a_la_bonne_date(): void
    {
        $facture = $this->facture(['status' => InvoiceStatus::Overdue, 'due_date' => '2026-12-01', 'last_reminder_sent_at' => '2026-12-04 09:00:00']);
        $this->payer($facture)->assertOk();
        $this->remettre($facture)->assertOk()->assertJsonPath('data.status', 'overdue');
        // Un décalage reçu est l'instant qu'il dit, pas son heure murale.
        $this->payer($facture, ['payment_method' => 'cash', 'paid_at' => '2026-12-18T01:00:00+01:00'])->assertOk()->assertJsonPath('data.paid_at', '2026-12-18T00:00:00+00:00');
    }

    public function test_l_annulation_d_un_preavis_se_rouvre_avec_la_facture_de_son_indemnite(): void
    {
        $facture = $this->facture();
        $bail = Lease::factory()->create([
            'agency_id' => $this->agency->id, 'property_id' => $this->property->id, 'landlord_id' => $this->landlord->id, 'tenant_id' => $this->customer->id,
            'status' => LeaseStatus::Terminating, 'early_termination_effective_date' => '2027-01-20', 'end_date' => '2027-11-20',
            'early_termination_invoice_id' => $facture->id, 'early_termination_requested_by' => $this->landlord->id,
        ]);
        $ouvert = fn () => $this->actingAsApi($this->admin)->getJson("/api/leases/{$bail->id}")->json('data.abilities.cancel_early_termination');

        $this->payer($facture)->assertOk();
        $this->assertFalse($ouvert());
        $this->remettre($facture)->assertOk();
        $this->assertTrue($ouvert());
        $this->deleteJson("/api/leases/{$bail->id}/early-termination")->assertOk();
        $this->assertSame(InvoiceStatus::Cancelled, $facture->refresh()->status);
    }

    public function test_reglee_en_ligne_rapprochee_ou_pas_payee_elle_ne_se_rouvre_pas(): void
    {
        $facture = $this->facture();
        $this->remettre($facture)->assertStatus(422)->assertJsonPath('code', 'invoice.cannot_reopen');
        $this->reglerParWebhook($facture->transaction_id, 50_000)->assertOk();
        $this->remettre($facture)->assertStatus(422)->assertJsonPath('code', 'invoice.reopen_settled_online');

        $rapprochee = $this->facture(['transaction_id' => null, 'metadata' => null]);
        $this->payer($rapprochee)->assertOk();
        $rapprochee->forceFill(['bank_reconciled_at' => now()])->saveQuietly();
        $this->remettre($rapprochee)->assertStatus(422)->assertJsonPath('code', 'invoice.reopen_reconciled');
        $this->assertSame(InvoiceStatus::Paid, $rapprochee->refresh()->status);
    }

    public function test_seul_l_administrateur_de_l_agence_la_remet_a_payer_avec_un_motif(): void
    {
        $facture = $this->facture();
        $this->payer($facture)->assertOk();
        $droit = fn (User $lecteur) => $this->actingAsApi($lecteur)->getJson("/api/invoices/{$facture->id}")->json('data.abilities.reopen');

        foreach ([$this->agent, $this->landlord, $this->client] as $refuse) {
            $this->remettre($facture, $refuse, [])->assertForbidden();
            $this->assertNotTrue($droit($refuse));
        }
        $this->assertTrue($droit($this->admin));
        $this->remettre($facture, corps: ['reason' => ' '])->assertStatus(422)->assertJsonValidationErrors('reason');
    }
}
