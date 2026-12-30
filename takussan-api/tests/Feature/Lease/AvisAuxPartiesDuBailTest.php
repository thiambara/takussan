<?php

namespace Tests\Feature\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\User;
use App\Notifications\LeaseDepositRefundNotification;
use App\Services\Model\PayoutService;
use App\Services\Notifications\NotificationRenderer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/** P355.03, P355.05, P355.07 et P355.08 (TCK-4053) — ce que le bailleur et le locataire apprennent d'un geste fait sur leur bail. */
class AvisAuxPartiesDuBailTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private User $bailleur;

    private User $locataire;

    private Lease $bail;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Storage::fake(config('media-library.disk_name'));
        $this->agence = $this->moneyAgency();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->bailleur = $this->landlordOf($this->agence);
        $this->locataire = User::factory()->create();
        $this->bail = $this->leaseOf($this->agence, $this->bailleur, 10);
        $this->bail->forceFill([
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $this->locataire->id])->id,
        ])->save();
    }

    /** @return list<int> les destinataires des avis portant ce code */
    private function avis(string $code): array
    {
        return AppNotification::query()->where('code', $code)->orderBy('id')->pluck('user_id')->map(fn ($id): int => (int) $id)->all();
    }

    private function texte(string $code): string
    {
        $avis = AppNotification::query()->where('code', $code)->latest('id')->firstOrFail();

        return app(NotificationRenderer::class)->render(NotificationCode::from($code), $avis->params, 'fr');
    }

    // ─── P355.03 — la restitution de la caution ──────────────────────────────────────────────

    private function restituer(User $par, float $montant = 300_000): Payout
    {
        $this->bail->forceFill(['deposit_amount' => 400_000, 'status' => LeaseStatus::Terminated])->save();
        $this->leasePayment($this->bail, 400_000, LeasePaymentType::Deposit);
        $corps = ['amount' => $montant] + ($montant < 400_000 ? ['reason' => 'Peinture du salon'] : []);
        $this->actingAsApi($par)->postJson("/api/leases/{$this->bail->id}/deposit-refund", $corps)->assertCreated();

        return Payout::query()->where('lease_id', $this->bail->id)->sole();
    }

    public function test_la_restitution_faite_par_l_agence_avertit_le_bailleur(): void
    {
        $this->restituer($this->admin);

        $this->assertSame([$this->bailleur->id], $this->avis('lease.deposit_refunded_landlord'));
        $texte = str_replace("\u{202F}", ' ', $this->texte('lease.deposit_refunded_landlord'));
        $this->assertStringContainsString('est enregistrée', $texte);
        $this->assertStringContainsString('Peinture du salon', $texte);
        $this->assertStringContainsString('100', $texte);
        app()->setLocale('fr');
        Notification::assertSentTo($this->locataire, LeaseDepositRefundNotification::class,
            fn (LeaseDepositRefundNotification $n): bool => str_contains(implode(' ', $n->toMail($this->locataire)->introLines), 'est enregistrée'));
    }

    public function test_sans_retenue_l_avis_ne_parle_pas_de_motif(): void
    {
        $this->restituer($this->admin, 400_000);

        $this->assertStringContainsString('sans retenue', $this->texte('lease.deposit_refunded_landlord'));
    }

    public function test_la_restitution_faite_par_le_bailleur_n_avertit_que_le_locataire(): void
    {
        $this->restituer($this->bailleur);

        $this->assertSame([], $this->avis('lease.deposit_refunded_landlord'));
        Notification::assertSentTo($this->locataire, LeaseDepositRefundNotification::class);
    }

    public function test_annulee_ou_echouee_les_deux_parties_l_apprennent(): void
    {
        $payout = $this->restituer($this->admin);
        app(PayoutService::class)->cancel($payout, $this->admin);

        $this->assertEqualsCanonicalizing([$this->locataire->id, $this->bailleur->id], $this->avis('lease.deposit_refund_reversed'));

        $this->actingAsApi($this->admin)->postJson("/api/leases/{$this->bail->id}/deposit-refund", ['amount' => 400_000])->assertCreated();
        $second = Payout::query()->where('lease_id', $this->bail->id)->latest('id')->firstOrFail();
        app(PayoutService::class)->markFailed($second, ['failed_reason' => 'Compte fermé'], $this->admin);
        $this->assertCount(4, $this->avis('lease.deposit_refund_reversed'));
    }

    // ─── P355.05 — l'activation par le contrat papier ────────────────────────────────────────

    private function activer(User $par): void
    {
        $this->travelTo('2026-10-01 10:00:00');
        $this->bail->forceFill(['status' => LeaseStatus::Draft, 'start_date' => '2026-10-01', 'end_date' => '2027-09-30', 'monthly_rent' => 150_000])->save();
        $this->actingAsApi($par)->post("/api/leases/{$this->bail->id}/activate", ['contract' => UploadedFile::fake()->create('bail.pdf', 20, 'application/pdf')], ['Accept' => 'application/json'])->assertOk();
    }

    public function test_le_bail_active_sur_papier_par_l_agence_avertit_le_bailleur_une_fois(): void
    {
        $this->activer($this->admin);

        $this->assertSame([$this->bailleur->id], $this->avis('lease.activated_landlord'));
        $this->assertStringContainsString('30 septembre 2027', $this->texte('lease.activated_landlord'));
    }

    public function test_active_par_le_bailleur_il_ne_s_ecrit_rien(): void
    {
        $this->activer($this->bailleur);

        $this->assertSame(LeaseStatus::Active, $this->bail->refresh()->status);
        $this->assertSame([], $this->avis('lease.activated_landlord'));
    }

    // ─── P355.07 — la ligne ajoutée à la main ────────────────────────────────────────────────

    public function test_une_ligne_ajoutee_avertit_le_locataire_sans_la_note(): void
    {
        $corps = ['amount' => 25_000, 'payment_type' => 'regularization', 'period_start' => '2026-10-01', 'period_end' => '2026-10-31', 'notes' => 'Compteur relevé par Paul'];
        $this->actingAsApi($this->admin)->postJson("/api/leases/{$this->bail->id}/payments", $corps)->assertCreated();

        $this->assertSame([$this->locataire->id], $this->avis('lease_payment.regularization_added'));
        $avis = AppNotification::query()->where('code', 'lease_payment.regularization_added')->sole();
        $this->assertStringNotContainsString('Paul', json_encode($avis->getAttributes()));
        $this->assertStringNotContainsString('due le', $this->texte('lease_payment.regularization_added'));

        $this->actingAsApi($this->bailleur)->postJson("/api/leases/{$this->bail->id}/payments", ['due_date' => '2026-11-05'] + $corps)->assertCreated();
        $this->assertSame([$this->locataire->id, $this->locataire->id], $this->avis('lease_payment.regularization_added'));
        $this->assertStringContainsString('due le 5 novembre 2026', $this->texte('lease_payment.regularization_added'));
        $this->assertSame(2, AppNotification::query()->count());
    }

    // ─── P355.08 — la pénalité de retard ─────────────────────────────────────────────────────

    /** @param  array<string, mixed>  $champs */
    private function loyerEnRetard(array $champs = []): LeasePayment
    {
        $loyer = $this->leasePayment($this->bail, 200_000, status: PaymentStatus::Late);
        $loyer->forceFill($champs)->save();

        return $loyer;
    }

    public function test_le_loyer_abandonne_dit_aussi_sa_penalite(): void
    {
        $penalise = $this->loyerEnRetard(['late_fee_amount' => 10_000, 'late_fee_applied_at' => now()]);
        $this->actingAsApi($this->admin)->postJson("/api/lease-payments/{$penalise->id}/write-off", ['reason' => 'Accord'])->assertOk();

        foreach (['lease_payment.written_off', 'lease_payment.written_off_landlord'] as $code) {
            $texte = preg_replace('/\s/u', ' ', $this->texte($code));
            $this->assertStringContainsString('200 000', $texte);
            $this->assertStringContainsString('pénalité de retard de 10 000', $texte);
        }

        $sans = $this->loyerEnRetard();
        $this->actingAsApi($this->admin)->postJson("/api/lease-payments/{$sans->id}/write-off", ['reason' => 'Accord'])->assertOk();
        $this->assertStringNotContainsString('pénalité', $this->texte('lease_payment.written_off'));
    }

    public function test_la_penalite_reglee_seule_avertit_les_deux_parties_sauf_l_auteur(): void
    {
        $penalite = ['late_fee_amount' => 10_000, 'late_fee_applied_at' => now()];
        $this->actingAsApi($this->admin)->postJson("/api/lease-payments/{$this->loyerEnRetard($penalite)->id}/late-fee/mark-paid")->assertOk();
        $this->assertSame([$this->locataire->id], $this->avis('lease_payment.late_fee_recorded'));
        $this->assertSame([$this->bailleur->id], $this->avis('lease_payment.late_fee_received_landlord'));

        $this->actingAsApi($this->bailleur)->postJson("/api/lease-payments/{$this->loyerEnRetard($penalite)->id}/late-fee/mark-paid")->assertOk();
        $this->assertCount(2, $this->avis('lease_payment.late_fee_recorded'));
        $this->assertCount(1, $this->avis('lease_payment.late_fee_received_landlord'));
    }

    // ─── P355.08 — le brouillon abandonné ────────────────────────────────────────────────────

    private function brouillonOuvertPar(User $ouvreur): Lease
    {
        $this->actingAsApi($ouvreur);
        $bail = $this->leaseOf($this->agence, $this->bailleur, 10);
        $bail->forceFill(['status' => LeaseStatus::Draft])->save();

        return $bail;
    }

    public function test_le_brouillon_du_bailleur_abandonne_par_un_autre_l_avertit(): void
    {
        $sien = $this->brouillonOuvertPar($this->bailleur);
        $this->actingAsApi($this->admin)->deleteJson("/api/leases/{$sien->id}")->assertSuccessful();
        $this->assertSame([$this->bailleur->id], $this->avis('lease.draft_abandoned'));

        // Ouvert par l'agence, ou abandonné par lui : rien.
        $agence = $this->brouillonOuvertPar($this->admin);
        $this->actingAsApi($this->admin)->deleteJson("/api/leases/{$agence->id}")->assertSuccessful();
        $lui = $this->brouillonOuvertPar($this->bailleur);
        $this->actingAsApi($this->bailleur)->deleteJson("/api/leases/{$lui->id}")->assertSuccessful();
        $this->assertCount(1, $this->avis('lease.draft_abandoned'));
    }
}
