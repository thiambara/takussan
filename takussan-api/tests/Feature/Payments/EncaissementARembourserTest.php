<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\BookingPayment;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\TaskStatus;
use App\Models\Invoice;
use App\Models\Task;
use App\Models\User;
use App\Services\Booking\BookingRefundTaskService;
use App\Services\Invoice\InvoiceRefundTaskService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * TCK-3742 (P320.02) — un encaissement en ligne arrivé sur une réservation CLOSE, ou sur une facture déjà
 * réglée ou annulée : le client lit « remboursement en cours », l'agence reçoit un avis juste et une tâche,
 * et « Doublon remboursé » les éteint. Le geste constate, il n'envoie aucune somme.
 */
class EncaissementARembourserTest extends ApiTestCase
{
    use RefreshDatabase, SceneDePaiementEnLigne;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Notification::fake();
        $this->monterLaScene();
    }

    private function acompteApresAnnulation(): BookingPayment
    {
        $acompte = $this->acompte(BookingStatus::Cancelled);
        $acompte->update(['status' => PaymentStatus::Cancelled]);
        $this->reglerParWebhook($acompte->transaction_id, 30_000)->assertOk();

        return $acompte->refresh();
    }

    private function factureRegleeDeuxFois(): Invoice
    {
        $facture = $this->facture();
        $this->actingAs($this->admin, 'sanctum')->postJson("/api/invoices/{$facture->id}/mark-paid")->assertOk();
        $this->reglerParWebhook($facture->transaction_id, 50_000)->assertOk();

        return $facture->refresh();
    }

    /** @return array<string, mixed> */
    private function fiche(User $lecteur, string $adresse): array
    {
        return $this->actingAs($lecteur, 'sanctum')->getJson($adresse)->assertOk()->json('data');
    }

    public function test_apres_l_annulation_un_succes_tardif_se_lit_a_rembourser_et_le_geste_l_eteint(): void
    {
        $acompte = $this->acompteApresAnnulation();
        $adresse = "/api/bookings/{$acompte->booking_id}";

        $auClient = $this->fiche($this->client, $adresse);
        $this->assertSame('pending', $auClient['refund_status']);
        $this->assertTrue($auClient['booking_payments'][0]['duplicate_refund_pending']);
        $this->assertFalse($auClient['booking_payments'][0]['abilities']['refund_duplicate']);
        $this->assertTrue($this->fiche($this->admin, $adresse)['booking_payments'][0]['abilities']['refund_duplicate']);

        $tache = Task::query()->where('metadata->kind', BookingRefundTaskService::KIND)->sole();
        $this->assertSame(TaskStatus::Open, $tache->status);
        $this->assertSame($this->agent->id, (int) $tache->assigned_to_id);

        $this->postJson("/api/booking-payments/{$acompte->id}/duplicate-refunded", ['note' => 'Rendu par Wave'])
            ->assertOk()->assertJsonPath('data.duplicate_refund_pending', false);

        $this->assertSame('refunded', $this->fiche($this->client, $adresse)['refund_status']);
        $this->assertSame(TaskStatus::Done, $tache->refresh()->status);
        $this->assertSame(PaymentStatus::Cancelled, $acompte->refresh()->status, 'le geste n\'écrit ni statut ni somme');
        $this->assertNull($acompte->refund_amount);
        $this->assertSame('Rendu par Wave', Activity::query()->where('event', 'duplicate_refunded')->sole()->properties['note']);

        $this->actingAs($this->admin, 'sanctum')->postJson("/api/booking-payments/{$acompte->id}/duplicate-refunded")
            ->assertStatus(409)->assertJsonPath('code', 'booking_payment.no_duplicate_to_refund');
    }

    public function test_l_avis_de_la_reservation_close_dit_vrai_et_ouvre_la_reservation(): void
    {
        $acompte = $this->acompteApresAnnulation();

        $this->assertSame([], self::avises(NotificationCode::PaymentDuplicate), '« déjà réglée » était faux');
        $avis = AppNotification::query()->where('code', NotificationCode::PaymentDuplicateBookingClosed->value)->where('user_id', $this->admin->id)->sole();
        $this->assertSame('/app/bookings/'.$acompte->booking_id, $avis->target['path']);
        $this->assertSame($acompte->booking->reference_number, $avis->params['reference']);
        $this->assertSame(30000.0, (float) $avis->params['amount']['amount']);
    }

    /** Une tâche déjà close par un premier remboursement se rouvre pour l'encaissement suivant. */
    public function test_une_tache_deja_close_se_rouvre(): void
    {
        $acompte = $this->acompteApresAnnulation();
        $this->actingAs($this->admin, 'sanctum')->postJson("/api/booking-payments/{$acompte->id}/duplicate-refunded")->assertOk();
        $second = BookingPayment::factory()->create([
            ...$acompte->only(['booking_id', 'amount', 'payment_type']), 'currency' => 'XOF', 'status' => PaymentStatus::Cancelled, 'paid_at' => null,
            'transaction_id' => 'cs_320_second', 'metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => 'cs_320_second']],
        ]);

        $this->reglerParWebhook($second->transaction_id, 30_000)->assertOk();

        $tache = Task::query()->where('metadata->kind', BookingRefundTaskService::KIND)->sole();
        $this->assertSame(TaskStatus::Open, $tache->status);
        $this->assertNull($tache->completed_at);
    }

    public function test_le_remboursement_du_fournisseur_eteint_aussi_la_tache(): void
    {
        $acompte = $this->acompteApresAnnulation();

        $this->rembourserParLeFournisseur($acompte, 30_000);

        $this->assertSame('refunded', $this->fiche($this->client, "/api/bookings/{$acompte->booking_id}")['refund_status']);
        $this->assertSame(TaskStatus::Done, Task::query()->where('metadata->kind', BookingRefundTaskService::KIND)->sole()->status);
    }

    /** Un autre acompte rendu à la main ne clôt pas la tâche tant que l'encaissement tardif attend. */
    public function test_la_tache_reste_ouverte_tant_qu_un_encaissement_attend(): void
    {
        $acompte = $this->acompteApresAnnulation();
        $regle = BookingPayment::factory()->paid()->create(['booking_id' => $acompte->booking_id, 'amount' => 5_000, 'currency' => 'XOF']);

        $this->actingAs($this->admin, 'sanctum')->postJson("/api/booking-payments/{$regle->id}/refund", ['refund_amount' => 5_000])->assertOk();

        $this->assertSame(TaskStatus::Open, Task::query()->where('metadata->kind', BookingRefundTaskService::KIND)->sole()->status);
    }

    /** Le client ne constate pas son propre remboursement ; ni une autre agence. */
    public function test_seul_qui_rembourse_constate(): void
    {
        $acompte = $this->acompteApresAnnulation();
        $facture = $this->factureRegleeDeuxFois();
        $ailleurs = $this->agencyAdmin(Agency::factory()->create());

        foreach ([$this->client, $ailleurs] as $refuse) {
            $this->actingAs($refuse, 'sanctum');
            $this->postJson("/api/booking-payments/{$acompte->id}/duplicate-refunded")->assertForbidden();
            $this->postJson("/api/invoices/{$facture->id}/duplicate-refunded")->assertForbidden();
        }
    }

    public function test_une_facture_reglee_deux_fois_se_lit_a_rembourser_et_le_geste_l_eteint(): void
    {
        $facture = $this->factureRegleeDeuxFois();
        $adresse = "/api/invoices/{$facture->id}";

        $auClient = $this->fiche($this->client, $adresse);
        $this->assertTrue($auClient['duplicate_refund_pending']);
        $this->assertFalse($auClient['abilities']['refund_duplicate']);
        $this->assertTrue($this->fiche($this->admin, $adresse)['abilities']['refund_duplicate']);

        $avis = AppNotification::query()->where('code', NotificationCode::PaymentDuplicate->value)->where('user_id', $this->admin->id)->sole();
        $this->assertSame('/app/payments?invoice='.$facture->id, $avis->target['path']);
        $tache = Task::query()->where('metadata->kind', InvoiceRefundTaskService::KIND)->sole();
        $this->assertSame(TaskStatus::Open, $tache->status);
        $this->assertSame($this->agent->id, (int) $tache->assigned_to_id);

        $this->postJson("{$adresse}/duplicate-refunded")->assertOk()->assertJsonPath('data.duplicate_refund_pending', false);

        $this->assertSame(TaskStatus::Done, $tache->refresh()->status);
        $this->assertSame(InvoiceStatus::Paid, $facture->refresh()->status);
        $this->postJson("{$adresse}/duplicate-refunded")->assertStatus(409)->assertJsonPath('code', 'invoice.no_duplicate_to_refund');
    }

    public function test_une_facture_annulee_puis_payee_a_son_propre_texte(): void
    {
        $facture = $this->facture(['status' => InvoiceStatus::Cancelled]);

        $this->reglerParWebhook($facture->transaction_id, 50_000)->assertOk();

        $this->assertSame([], self::avises(NotificationCode::PaymentDuplicate));
        $this->assertSame(self::ids($this->admin), self::avises(NotificationCode::PaymentDuplicateInvoiceCancelled));
    }
}
