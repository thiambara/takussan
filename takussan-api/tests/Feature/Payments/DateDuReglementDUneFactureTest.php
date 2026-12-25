<?php

namespace Tests\Feature\Payments;

use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PaymentMethod;
use App\Models\Invoice;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\LaravelPdf\Drivers\PdfDriver;
use Spatie\LaravelPdf\PdfOptions;
use Tests\ApiTestCase;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * TCK-3750 (P320.05) — quand et comment une facture a été réglée, sur la fiche et sur le PDF : la date se pose une
 * fois, et le moyen ne se dit que s'il a réellement soldé la facture en ligne.
 */
class DateDuReglementDUneFactureTest extends ApiTestCase
{
    use RefreshDatabase, SceneDePaiementEnLigne;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Notification::fake();
        $this->monterLaScene();
        $this->travelTo('2026-12-20 10:00:00');
        $this->actingAs($this->admin, 'sanctum');
    }

    /** Le vrai service, donc sa langue d'acte ; seul le pilote est remplacé, pour lire le HTML qu'il reçoit. */
    private function pdf(Invoice $facture): string
    {
        $pilote = new class implements PdfDriver
        {
            public string $html = '';

            public function generatePdf(string $html, ?string $headerHtml, ?string $footerHtml, PdfOptions $options): string
            {
                $this->html = $html;

                return '%PDF-1.4';
            }

            public function savePdf(string $html, ?string $headerHtml, ?string $footerHtml, PdfOptions $options, string $path): void
            {
                $this->html = $html;
            }
        };
        $this->app->instance(PdfDriver::class, $pilote);
        $this->get("/api/invoices/{$facture->id}/pdf")->assertOk();

        return (string) preg_replace('/\s+/u', ' ', html_entity_decode(strip_tags($pilote->html)));
    }

    private function assertFiche(Invoice $facture, ?string $date, ?string $moyen): void
    {
        $this->getJson("/api/invoices/{$facture->id}")->assertOk()
            ->assertJsonPath('data.paid_at', $date)
            ->assertJsonPath('data.paid_online_by', $moyen);
    }

    public function test_reglee_en_ligne_la_date_et_le_moyen_se_lisent(): void
    {
        $facture = $this->facture();
        $this->assertFiche($facture, null, null);

        $this->reglerParWebhook($facture->transaction_id, 50_000)->assertOk();
        $this->travelTo('2026-12-24 10:00:00');
        $this->reglerParWebhook($facture->transaction_id, 50_000)->assertOk();

        $this->assertFiche($facture, '2026-12-20T10:00:00+00:00', 'wave');
        $this->assertStringContainsString('Payée le 20/12/2026 par Wave', $this->pdf($facture));
    }

    public function test_marquee_payee_a_la_main_la_date_se_lit_sans_moyen(): void
    {
        $facture = $this->facture(['transaction_id' => null, 'metadata' => null]);
        $this->postJson("/api/invoices/{$facture->id}/mark-paid")->assertOk();

        $this->assertFiche($facture, '2026-12-20T10:00:00+00:00', null);
        $page = $this->pdf($facture);
        $this->assertStringContainsString('Payée le 20/12/2026', $page);
        $this->assertStringNotContainsString('Payée le 20/12/2026 par', $page);
    }

    /** `payment_method` se pose à l'ouverture du paiement en ligne : un essai abandonné l'y laisse. */
    public function test_un_essai_en_ligne_abandonne_puis_regle_a_la_main_ne_dit_aucun_moyen(): void
    {
        $facture = $this->facture(['payment_method' => PaymentMethod::Wave->value]);
        $this->postJson("/api/invoices/{$facture->id}/mark-paid")->assertOk();

        $this->assertFiche($facture, '2026-12-20T10:00:00+00:00', null);
        $this->assertStringNotContainsString('Wave', $this->pdf($facture));
    }

    /** Le moyen est celui du checkout qui a soldé, pas du dernier ouvert. */
    public function test_deux_essais_le_moyen_est_celui_qui_a_solde(): void
    {
        $facture = $this->facture(['payment_method' => PaymentMethod::OrangeMoney->value, 'transaction_id' => 'om_2', 'metadata' => ['gateway' => [
            'provider' => 'orange_money', 'transaction_id' => 'om_2',
            'transactions' => [
                ['transaction_id' => 'cs_320_facture', 'provider' => 'wave', 'integration_id' => $this->integration->id, 'amount' => 50_000, 'currency' => 'XOF'],
                ['transaction_id' => 'om_2', 'provider' => 'orange_money', 'amount' => 50_000, 'currency' => 'XOF'],
            ],
        ]]]);
        $this->reglerParWebhook('cs_320_facture', 50_000)->assertOk();

        $this->assertSame(InvoiceStatus::Paid, $facture->refresh()->status);
        $this->assertFiche($facture, '2026-12-20T10:00:00+00:00', 'wave');
    }

    /** Payée avant la colonne : aucune date inventée, ni sur la fiche ni sur le PDF. */
    public function test_une_facture_deja_payee_reste_sans_date(): void
    {
        $facture = $this->facture(['status' => InvoiceStatus::Paid]);

        $this->assertFiche($facture, null, null);
        $page = $this->pdf($facture);
        $this->assertStringContainsString('Statut Payée', $page);
        $this->assertStringNotContainsString('Payée le', $page);
    }

    /** @return array<string, array{InvoiceStatus, InvoiceKind, string}> */
    public static function statuts(): array
    {
        return [
            'draft' => [InvoiceStatus::Draft, InvoiceKind::Invoice, 'Brouillon'],
            'sent' => [InvoiceStatus::Sent, InvoiceKind::Invoice, 'Envoyée'],
            'overdue' => [InvoiceStatus::Overdue, InvoiceKind::Invoice, 'En retard'],
            'paid' => [InvoiceStatus::Paid, InvoiceKind::Invoice, 'Payée'],
            'cancelled' => [InvoiceStatus::Cancelled, InvoiceKind::Invoice, 'Annulée'],
            'void' => [InvoiceStatus::Void, InvoiceKind::Invoice, 'Annulée'],
            'avoir' => [InvoiceStatus::Void, InvoiceKind::CreditNote, 'Émis'],
        ];
    }

    #[DataProvider('statuts')]
    public function test_le_pdf_dit_chaque_statut_en_francais(InvoiceStatus $statut, InvoiceKind $nature, string $libelle): void
    {
        $page = $this->pdf($this->facture(['status' => $statut, 'kind' => $nature]));

        $this->assertStringContainsString('Statut '.$libelle.' ', $page);
    }
}
