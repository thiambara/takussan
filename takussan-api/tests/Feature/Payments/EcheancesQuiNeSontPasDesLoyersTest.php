<?php

namespace Tests\Feature\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Events\Payments\LeasePaymentRefunded;
use App\Events\Payments\LeasePaymentSettledOnline;
use App\Jobs\SendLeasePaymentReminders;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\MessageType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Message;
use App\Models\User;
use App\Services\Messaging\SallesDuFil;
use App\Services\Model\LeasePaymentService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-4058 (angle 358) — une caution, des charges, une régularisation ou une pénalité ne se disent pas « loyer » : ni aux
 * relances, ni à l'avis du bailleur, ni au remboursement, ni dans le fil du bail ; et le locataire les lit dans son dû.
 */
class EcheancesQuiNeSontPasDesLoyersTest extends TestCase
{
    use RefreshDatabase;

    private Lease $bail;

    private User $locataire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Carbon::setTestNow('2026-10-06 08:00:00');
        $this->locataire = User::factory()->create(['preferred_language' => 'fr']);
        $this->bail = Lease::factory()->active()->create([
            'tenant_id' => Customer::factory()->create(['user_id' => $this->locataire->id])->id,
            'landlord_id' => User::factory()->create(['preferred_language' => 'fr'])->id,
            'currency' => Currency::XOF, 'signed_at' => now()->subYear(),
        ]);
    }

    private function echeance(LeasePaymentType $type, int $montant, string $date = '2026-09-29', PaymentStatus $statut = PaymentStatus::Late): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $this->bail->id, 'payer_id' => $this->bail->tenant_id, 'payment_type' => $type,
            'amount' => $montant, 'currency' => Currency::XOF, 'status' => $statut, 'due_date' => $date,
            'late_fee_amount' => null, 'late_fee_applied_at' => null, 'late_fee_paid_at' => null,
        ]);
    }

    /** @return list<string> titre puis corps de chaque avis */
    private function lus(User $qui, NotificationCode $code): array
    {
        return AppNotification::query()->where('user_id', $qui->id)->where('code', $code->value)->orderBy('id')->get()
            ->map(fn (AppNotification $a): string => $a->title.' / '.$a->body)->all();
    }

    /** @return array<string, array{0: LeasePaymentType, 1: string}> */
    public static function lignesPoseesALaMain(): array
    {
        return [
            'régularisation' => [LeasePaymentType::Regularization, 'régularisation de charges'],
            'pénalité' => [LeasePaymentType::Penalty, 'pénalité'],
        ];
    }

    #[DataProvider('lignesPoseesALaMain')]
    public function test_la_relance_nomme_la_ligne_et_non_un_loyer(LeasePaymentType $type, string $nom): void
    {
        $this->echeance($type, 12000);
        app()->call([new SendLeasePaymentReminders, 'handle']);

        foreach ([[$this->locataire, NotificationCode::LeasePaymentOverdue], [$this->bail->landlord, NotificationCode::LeasePaymentOverdueLandlord]] as [$qui, $code]) {
            $avis = $this->lus($qui, $code);
            $this->assertCount(1, $avis);
            $this->assertStringContainsString($nom, $avis[0]);
            $this->assertStringNotContainsStringIgnoringCase('loyer', $avis[0]);
        }
    }

    public function test_un_loyer_et_une_regularisation_du_meme_jour_ne_s_additionnent_pas_sous_le_mot_loyer(): void
    {
        $this->echeance(LeasePaymentType::Rent, 150000);
        $this->echeance(LeasePaymentType::Regularization, 12000);
        app()->call([new SendLeasePaymentReminders, 'handle']);

        $montants = AppNotification::query()->where('user_id', $this->locataire->id)->where('code', NotificationCode::LeasePaymentOverdue->value)
            ->orderBy('id')->get()->map(fn (AppNotification $a): array => [$a->params['amount']['amount'], $a->params['kind'] ?? null])->all();
        $this->assertSame([['150000.00', null], ['12000.00', 'regularization']], $montants);
    }

    public function test_des_charges_encaissees_ne_sont_pas_un_loyer_recu(): void
    {
        $service = app(LeasePaymentService::class);
        $service->markPaid($this->echeance(LeasePaymentType::Charges, 20000));
        event(new LeasePaymentSettledOnline($this->echeance(LeasePaymentType::Penalty, 5000, statut: PaymentStatus::Paid)->id));
        $service->markPaid($this->echeance(LeasePaymentType::Rent, 150000));

        $avis = $this->lus($this->bail->landlord, NotificationCode::LeasePaymentReceivedLandlord);
        $this->assertCount(3, $avis);
        $this->assertStringStartsWith('Paiement reçu : ', $avis[0]);
        $this->assertStringContainsString('(charges)', $avis[0]);
        $this->assertStringContainsString('(pénalité)', $avis[1]);
        $this->assertStringStartsWith('Loyer reçu : ', $avis[2]);
    }

    public function test_une_caution_remboursee_n_est_pas_un_loyer_rembourse(): void
    {
        event(new LeasePaymentRefunded($this->echeance(LeasePaymentType::Deposit, 300000, statut: PaymentStatus::Refunded)->id, 300000.0));

        foreach ([[$this->locataire, NotificationCode::LeasePaymentRefunded], [$this->bail->landlord, NotificationCode::LeasePaymentRefundedLandlord]] as [$qui, $code]) {
            $avis = $this->lus($qui, $code);
            $this->assertCount(1, $avis);
            $this->assertStringContainsString('caution', $avis[0]);
            $this->assertStringNotContainsStringIgnoringCase('loyer', $avis[0]);
        }
    }

    public function test_le_fil_du_bail_recoit_la_nature_de_ce_qui_est_paye(): void
    {
        app(SallesDuFil::class)->ouvrir($this->bail);
        app(LeasePaymentService::class)->markPaid($this->echeance(LeasePaymentType::Deposit, 300000));

        $donnees = Message::query()->where('type', MessageType::Event->value)->whereIn('content', ['lease_payment.paid', 'lease_payment.receipt_issued'])
            ->orderBy('id')->get()->map(fn (Message $m): ?string => $m->metadata['data']['kind'] ?? null)->all();
        $this->assertSame(['deposit', 'deposit'], $donnees);
    }

    public function test_une_regularisation_et_une_penalite_posee_entrent_dans_ce_que_doit_le_locataire(): void
    {
        $this->echeance(LeasePaymentType::Rent, 150000, statut: PaymentStatus::Paid);
        $this->echeance(LeasePaymentType::Regularization, 12000);
        $this->echeance(LeasePaymentType::Penalty, 5000);
        $this->echeance(LeasePaymentType::Deposit, 300000);
        Sanctum::actingAs($this->locataire);

        $resume = $this->getJson('/api/me/rent-summary')->assertOk()->json('data');
        $this->assertSame('due', $resume['schedule_state']);
        $this->assertEqualsWithDelta(17000, $resume['total_due'], 0.01);
        $this->assertSame(['regularization', 'penalty'], array_column($resume['items'], 'kind'));
    }
}
