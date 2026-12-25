<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Models\AppNotification;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\Profiles\AgencyAdminProfile;
use App\Notifications\CodedNotification;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\WebhookAuthority;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * P320.04 — une facture que le fournisseur rembourse : l'émetteur et les administrateurs le savent, la fiche le dit,
 * le statut reste `paid` (TCK-3746) ; l'avoir est un geste proposé, jamais automatique (TCK-3748).
 */
class FactureRembourseeTest extends ApiTestCase
{
    use RefreshDatabase, SceneDePaiementEnLigne;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Notification::fake();
        $this->monterLaScene();
    }

    private function facturePayee(): Invoice
    {
        $facture = $this->facture();
        $this->reglerParWebhook($facture->transaction_id, 50_000)->assertOk();

        return $facture->refresh();
    }

    private function rembourseeA(int $somme): Invoice
    {
        $facture = $this->facturePayee();
        $this->rembourserParLeFournisseur($facture, $somme);

        return $facture->refresh();
    }

    public function test_un_remboursement_previent_l_emetteur_et_les_administrateurs_et_se_lit_sur_la_fiche(): void
    {
        $retire = $this->agencyAdmin($this->agency);
        AgencyAdminProfile::query()->where('user_id', $retire->id)->update(['status' => 'suspended']);
        $facture = $this->facturePayee();
        $this->actingAs($this->admin, 'sanctum')->getJson("/api/invoices/{$facture->id}")->assertOk()->assertJsonPath('data.refund', null);

        $this->travelTo(now()->addDay()->startOfSecond());
        $this->rembourserParLeFournisseur($facture, 20_000);
        $date = now()->toIso8601String();
        $this->travelTo(now()->addDay());
        $this->rembourserParLeFournisseur($facture, 20_000);

        $this->assertSame(InvoiceStatus::Paid, $facture->refresh()->status);
        $this->assertSame(self::ids($this->admin, $this->agent), self::avises(NotificationCode::InvoiceRefunded), 'un seul avis chacun, rejeu compris');
        $avis = AppNotification::query()->where('code', NotificationCode::InvoiceRefunded->value)->where('user_id', $this->agent->id)->sole();
        $this->assertSame(20_000.0, (float) $avis->params['amount']['amount']);
        $this->assertSame('/app/payments?invoice='.$facture->id, $avis->target['path']);
        Notification::assertSentTo($this->agent, CodedNotification::class, fn (CodedNotification $n, array $canaux): bool => $n->code === NotificationCode::InvoiceRefunded && $canaux === ['mail']);

        foreach ([$this->admin, $this->client] as $lecteur) {
            $this->actingAs($lecteur, 'sanctum')->getJson("/api/invoices/{$facture->id}")->assertOk()
                ->assertJsonPath('data.status', 'paid')
                ->assertJsonPath('data.refund', ['amount' => 20_000, 'at' => $date]);
        }
    }

    /** Sans montant annoncé, c'est le total de la facture ; l'événement peut aussi précéder le règlement. */
    public function test_un_remboursement_recu_avant_le_reglement_s_applique_avec_lui(): void
    {
        $facture = $this->facture();
        app(PaymentGatewayService::class)->applyEventToMatchingPayment(new PaymentEvent(
            'wave', PaymentEvent::TYPE_REFUNDED, $facture->transaction_id, [], WebhookAuthority::of($this->integration),
        ));
        $this->assertSame([], self::avises(NotificationCode::InvoiceRefunded));

        $this->reglerParWebhook($facture->transaction_id, 50_000)->assertOk();

        $this->assertSame(InvoiceStatus::Paid, $facture->refresh()->status);
        $this->assertSame(self::ids($this->admin, $this->agent), self::avises(NotificationCode::InvoiceRefunded));
        $this->actingAs($this->admin, 'sanctum')->getJson("/api/invoices/{$facture->id}")->assertOk()->assertJsonPath('data.refund.amount', 50_000);
    }

    /** L'encaissement en trop rendu n'est pas un remboursement de la facture (TCK-3742). */
    public function test_le_doublon_rendu_ne_dit_pas_la_facture_remboursee(): void
    {
        $facture = $this->facture(['status' => InvoiceStatus::Paid, 'metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => 'cs_320_facture', 'settled_by' => 'manual']]]);
        $this->reglerParWebhook($facture->transaction_id, 50_000)->assertOk();
        $this->rembourserParLeFournisseur($facture, 50_000);

        $this->assertSame([], self::avises(NotificationCode::InvoiceRefunded));
        $this->actingAs($this->admin, 'sanctum')->getJson("/api/invoices/{$facture->id}")->assertOk()->assertJsonPath('data.refund', null);
    }

    public function test_l_avoir_se_propose_et_ne_s_emet_que_par_le_geste(): void
    {
        $facture = $this->rembourseeA(50_000);
        $this->assertSame(0, Invoice::query()->where('kind', InvoiceKind::CreditNote->value)->count(), 'jamais automatique');
        $this->actingAs($this->client, 'sanctum')->getJson("/api/invoices/{$facture->id}")->assertOk()->assertJsonPath('data.abilities.credit', false);
        $this->postJson("/api/invoices/{$facture->id}/credit-note")->assertForbidden();
        $this->actingAs($this->admin, 'sanctum')->getJson("/api/invoices/{$facture->id}")->assertOk()->assertJsonPath('data.abilities.credit', true);

        $this->postJson("/api/invoices/{$facture->id}/credit-note")->assertOk()
            ->assertJsonPath('data.status', 'paid')
            ->assertJsonPath('data.credit_notes.0.total_amount', 50_000)
            ->assertJsonPath('data.abilities.credit', false);

        $avoir = Invoice::query()->where('credited_invoice_id', $facture->id)->sole();
        $this->assertSame([InvoiceKind::CreditNote, InvoiceStatus::Void, $this->admin->id], [$avoir->kind, $avoir->status, $avoir->issued_by_id]);
        $this->assertNotNull($avoir->sequence_number);
        $this->postJson("/api/invoices/{$facture->id}/credit-note")->assertStatus(422)->assertJsonPath('code', 'invoice.cannot_credit');
        $this->assertSame(1, Invoice::query()->where('credited_invoice_id', $facture->id)->count());
    }

    /** L'avoir reprend tout le montant : une facture non remboursée, ou en partie seulement, n'en a pas. */
    public function test_sans_remboursement_total_aucun_avoir(): void
    {
        foreach ([$this->facturePayee(), null] as $facture) {
            if ($facture === null) {
                $facture = Invoice::query()->sole();
                $this->rembourserParLeFournisseur($facture, 20_000);
            }
            $this->actingAs($this->admin, 'sanctum')->getJson("/api/invoices/{$facture->id}")->assertOk()->assertJsonPath('data.abilities.credit', false);
            $this->postJson("/api/invoices/{$facture->id}/credit-note")->assertStatus(422)->assertJsonPath('code', 'invoice.cannot_credit');
        }
    }
}
