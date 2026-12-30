<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Models\AppNotification;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\AgentProfile;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;
use Tests\Support\EnvoisParCode;
use Tests\Support\SceneDePaiementEnLigne;

/**
 * TCK-3740 (P320.01) — à la SEULE transition vers `paid` d'un paiement en ligne, l'acompte d'une
 * réservation et une facture préviennent le client et ceux qui les suivent, par la cloche et l'e-mail.
 * Avant, l'événement de règlement ne partait que pour une échéance de loyer.
 */
class AvisDeReglementEnLigneTest extends ApiTestCase
{
    use EnvoisParCode, RefreshDatabase, SceneDePaiementEnLigne;

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Notification::fake();
        $this->monterLaScene();
    }

    public function test_un_acompte_paye_en_ligne_previent_le_client_et_les_personnes_de_la_reservation_une_seule_fois(): void
    {
        $acompte = $this->acompte();

        $this->reglerParWebhook($acompte->transaction_id)->assertOk();
        $this->reglerParWebhook($acompte->transaction_id)->assertOk();

        $this->assertSame(PaymentStatus::Paid, $acompte->refresh()->status);
        $this->assertSame(self::ids($this->client), self::avises(NotificationCode::BookingPaymentReceived));
        $this->assertSame(self::ids($this->agent, $this->landlord), self::avises(NotificationCode::BookingPaymentReceivedStaff), 'le personnel est déjà prévenu par l\'agent : aucun administrateur');

        $auClient = AppNotification::query()->where('user_id', $this->client->id)->sole();
        $this->assertSame(['amount' => '30000.00', 'currency' => 'XOF'], $auClient->params['amount']);
        $this->assertSame($acompte->booking->reference_number, $auClient->params['reference']);
        $this->assertSame('Villa des Almadies', $auClient->params['property']);
        $this->assertSame('/app/bookings/'.$acompte->booking_id, $auClient->target['path']);
        $aLAgent = AppNotification::query()->where('user_id', $this->agent->id)->sole();
        $this->assertSame('Awa Diop', $aLAgent->params['customer']);
    }

    /** Cloche et e-mail, jamais un canal mobile, même vers un téléphone vérifié. */
    public function test_l_avis_part_par_e_mail_sans_canal_mobile(): void
    {
        $this->client->forceFill(['phone' => '+221771234567', 'phone_verified_at' => now()])->save();
        $this->reglerParWebhook($this->acompte()->transaction_id)->assertOk();

        Notification::assertSentTo($this->client, CodedNotification::class, fn (CodedNotification $n, array $canaux): bool => $n->code === NotificationCode::BookingPaymentReceived && $canaux === ['mail']);
    }

    public function test_sans_personnel_parmi_ses_personnes_la_reservation_previent_les_administrateurs_actifs(): void
    {
        $parti = $this->agencyAdmin($this->agency);
        $parti->forceFill(['status' => UserStatus::Blocked])->save();
        $acompte = $this->acompte(reservation: ['created_by_id' => $this->client->id]);

        $this->reglerParWebhook($acompte->transaction_id)->assertOk();

        $this->assertSame(self::ids($this->admin, $this->landlord), self::avises(NotificationCode::BookingPaymentReceivedStaff));
        $this->assertSame(self::ids($this->client), self::avises(NotificationCode::BookingPaymentReceived));
    }

    public function test_une_facture_payee_en_ligne_previent_le_client_et_son_emetteur_une_seule_fois(): void
    {
        $facture = $this->facture();

        $this->reglerParWebhook($facture->transaction_id)->assertOk();
        $this->reglerParWebhook($facture->transaction_id)->assertOk();

        $this->assertSame(InvoiceStatus::Paid, $facture->refresh()->status);
        $this->assertSame(self::ids($this->client), self::avises(NotificationCode::InvoicePaidOnline));
        $this->assertSame(self::ids($this->agent), self::avises(NotificationCode::InvoicePaidOnlineStaff));
        $aLEmetteur = AppNotification::query()->where('user_id', $this->agent->id)->sole();
        $this->assertSame($facture->reference_number, $aLEmetteur->params['reference'], 'le numéro attribué au règlement');
        $this->assertSame(['amount' => '50000.00', 'currency' => 'XOF'], $aLEmetteur->params['amount']);
        $this->assertSame('/app/payments?invoice='.$facture->id, $aLEmetteur->target['path']);
    }

    public function test_l_emetteur_parti_laisse_la_place_aux_administrateurs_actifs(): void
    {
        AgentProfile::query()->where('user_id', $this->agent->id)->delete();
        $facture = $this->facture();

        $this->reglerParWebhook($facture->transaction_id)->assertOk();

        $this->assertSame(self::ids($this->admin), self::avises(NotificationCode::InvoicePaidOnlineStaff));
    }

    /** Un encaissement saisi à la main n'envoie aucun avis (décision du porteur). */
    public function test_un_encaissement_saisi_a_la_main_ne_previent_personne(): void
    {
        $facture = $this->facture(['metadata' => null, 'transaction_id' => null]);
        $reservation = $this->acompte()->booking;
        $this->actingAs($this->admin, 'sanctum');

        $this->postJson("/api/invoices/{$facture->id}/mark-paid")->assertOk();
        $this->postJson("/api/bookings/{$reservation->id}/payments", ['amount' => 30000, 'payment_type' => 'deposit', 'payment_method' => 'cash'])->assertCreated();

        foreach ([NotificationCode::InvoicePaidOnline, NotificationCode::InvoicePaidOnlineStaff, NotificationCode::BookingPaymentReceived, NotificationCode::BookingPaymentReceivedStaff] as $code) {
            $this->assertSame([], self::avises($code), $code->value);
        }
    }
}
