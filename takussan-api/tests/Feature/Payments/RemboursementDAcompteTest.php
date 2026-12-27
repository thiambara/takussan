<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Models\AppNotification;
use App\Models\BookingPayment;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\PaymentStatus;
use App\Notifications\CodedNotification;
use App\Services\Pdf\DocumentPdfService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * TCK-3744 (P320.03) — un acompte remboursé prévient le client et le bailleur, au montant rendu CETTE fois,
 * que l'argent parte par le fournisseur ou par l'agence ; et son reçu reste servi, avec la somme rendue.
 */
class RemboursementDAcompteTest extends ApiTestCase
{
    use RefreshDatabase, SceneDePaiementEnLigne;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Notification::fake();
        $this->monterLaScene();
    }

    private function acomptePaye(): BookingPayment
    {
        $acompte = $this->acompte(BookingStatus::Confirmed);
        $this->reglerParWebhook($acompte->transaction_id, 30_000)->assertOk();

        return $acompte->refresh();
    }

    /** @return array<string, array{string, int, PaymentStatus}> */
    public static function remboursements(): array
    {
        return [
            'fournisseur, total' => ['fournisseur', 30_000, PaymentStatus::Refunded],
            'fournisseur, partiel' => ['fournisseur', 10_000, PaymentStatus::Paid],
            'agence, total' => ['agence', 30_000, PaymentStatus::Refunded],
            'agence, partiel' => ['agence', 10_000, PaymentStatus::Paid],
        ];
    }

    #[DataProvider('remboursements')]
    public function test_un_remboursement_previent_le_client_et_le_bailleur(string $chemin, int $somme, PaymentStatus $statut): void
    {
        $acompte = $this->acomptePaye();

        if ($chemin === 'fournisseur') {
            $this->rembourserParLeFournisseur($acompte, $somme);
            $this->rembourserParLeFournisseur($acompte, $somme);
        } else {
            $this->actingAs($this->admin, 'sanctum')->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => $somme])->assertOk();
        }

        $this->assertSame($statut, $acompte->refresh()->status);
        $this->assertSame(self::ids($this->client), self::avises(NotificationCode::BookingPaymentRefunded), 'un seul avis, rejeu compris');
        $this->assertSame(self::ids($this->landlord), self::avises(NotificationCode::BookingPaymentRefundedLandlord));
        $avis = AppNotification::query()->where('code', NotificationCode::BookingPaymentRefunded->value)->sole();
        $this->assertSame((float) $somme, (float) $avis->params['amount']['amount']);
        $this->assertSame('/app/bookings/'.$acompte->booking_id, $avis->target['path']);
        Notification::assertSentTo($this->client, CodedNotification::class, fn (CodedNotification $n, array $canaux): bool => $n->code === NotificationCode::BookingPaymentRefunded && $canaux === ['mail']);
    }

    /** Deux remboursements partiels : deux avis, chacun à SA somme et non au cumul. */
    public function test_chaque_remboursement_partiel_dit_sa_propre_somme(): void
    {
        $acompte = $this->acomptePaye();
        $this->actingAs($this->admin, 'sanctum');

        foreach ([10_000, 5_000] as $somme) {
            $this->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => $somme])->assertOk();
        }

        $sommes = AppNotification::query()->where('code', NotificationCode::BookingPaymentRefunded->value)->orderBy('id')->get()
            ->map(fn (AppNotification $n): float => (float) $n->params['amount']['amount'])->all();
        $this->assertSame([10000.0, 5000.0], $sommes);
    }

    /** @return array<string, array{int, string, string, ?string}> la somme rendue, la mention attendue, celle absente, la ligne « Remboursé » */
    public static function recus(): array
    {
        return [
            'rien rendu' => [0, 'Acquittée', 'Remboursée', null],
            'une part rendue' => [10_000, 'Acquittée', 'Remboursée', '10 000'],
            'tout rendu' => [30_000, 'Remboursée', 'Acquittée', '30 000'],
        ];
    }

    #[DataProvider('recus')]
    public function test_le_recu_reste_servi_et_dit_la_somme_rendue(int $somme, string $mention, string $absente, ?string $rendu): void
    {
        $acompte = $this->acomptePaye();
        if ($somme > 0) {
            $this->actingAs($this->admin, 'sanctum')->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => $somme])->assertOk();
        }
        $page = '';
        $this->mock(DocumentPdfService::class)->shouldReceive('render')->andReturnUsing(function (string $gabarit, array $donnees) use (&$page): string {
            $page = (string) preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags(view($gabarit, $donnees)->render())));

            return '%PDF-1.4';
        });

        $this->actingAs($this->client, 'sanctum')->get("/api/booking-payments/{$acompte->id}/receipt")->assertOk();

        $this->assertStringContainsString($mention, $page);
        $this->assertStringNotContainsString($absente, $page);
        $rendu === null
            ? $this->assertStringNotContainsString('Remboursé', $page)
            : $this->assertMatchesRegularExpression('/Remboursé '.$rendu.'/u', $page);
    }

    public function test_un_paiement_jamais_regle_n_a_toujours_pas_de_recu(): void
    {
        $this->actingAs($this->client, 'sanctum')->getJson('/api/booking-payments/'.$this->acompte()->id.'/receipt')
            ->assertStatus(422)->assertJsonPath('code', 'booking_payment.receipt_unpaid');
    }
}
