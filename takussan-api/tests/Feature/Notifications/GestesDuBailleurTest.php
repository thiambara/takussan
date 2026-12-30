<?php

namespace Tests\Feature\Notifications;

use App\Domain\Notifications\NotificationCode;
use App\Events\Payments\BookingPaymentRefunded;
use App\Models\AppNotification;
use App\Models\BookingPayment;
use App\Models\CommissionEntry;
use App\Models\Customer;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgentProfile;
use App\Models\Setting;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\MaintenanceActors;
use Tests\TestCase;

/**
 * P351.04 à P351.09 (TCK-4051) — ce que le bailleur fait lui-même, l'agence l'apprend, et lui ne reçoit pas l'avis de son
 * propre geste. Fait par le personnel, rien de neuf ne part à l'agence.
 */
class GestesDuBailleurTest extends TestCase
{
    use BuildsBookingStakeholders, MaintenanceActors, RefreshDatabase;

    private User $admin;

    private Customer $locataire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-10 10:00:00');
        $this->buildStakeholders();
        $this->agency->forceFill(['commission_rate' => 10, 'is_verified' => true])->save();
        $this->admin = $this->agencyAdmin($this->agency);
        $this->locataire = Customer::factory()->create(['agency_id' => $this->agency->id, 'user_id' => $this->client->id]);
    }

    /** @return list<int> les comptes avertis par ce code, dans l'ordre */
    private static function avises(NotificationCode ...$codes): array
    {
        return AppNotification::query()->whereIn('code', array_column($codes, 'value'))->orderBy('user_id')->pluck('user_id')->map(fn ($id) => (int) $id)->all();
    }

    private function assertClocheEtEmail(User $qui, NotificationCode $code): void
    {
        Notification::assertSentTo($qui, CodedNotification::class, fn (CodedNotification $n, array $canaux): bool => $n->code === $code && $canaux === ['mail']);
    }

    /** @param  array<string, mixed>  $champs */
    private function bail(array $champs = []): Lease
    {
        return Lease::factory()->create($champs + [
            'property_id' => $this->property->id, 'agency_id' => $this->agency->id, 'landlord_id' => $this->landlord->id,
            'tenant_id' => $this->locataire->id, 'agent_id' => $this->agent->id, 'status' => LeaseStatus::Active, 'monthly_rent' => 200_000,
            'start_date' => '2026-01-01', 'end_date' => '2026-12-31', 'signed_at' => '2026-01-01',
        ]);
    }

    private function echeance(Lease $bail, LeasePaymentType $type = LeasePaymentType::Rent, array $champs = []): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'payer_id' => $bail->tenant_id, 'payment_type' => $type, 'status' => PaymentStatus::Pending, 'amount' => 200_000,
            'due_date' => '2026-12-05', 'paid_at' => null, 'payment_method' => null, 'collector_id' => null, 'transaction_id' => null, ...$champs,
        ]);
    }

    private function en(User $qui): static
    {
        Sanctum::actingAs($qui);

        return $this;
    }

    /* ─── P351.04 et P351.09 : les sommes ─── */

    #[TestWith(['loyer'])]
    #[TestWith(['caution'])]
    #[TestWith(['penalite'])]
    public function test_une_somme_du_bail_recue_par_le_bailleur_s_annonce_a_l_agent(string $quoi): void
    {
        $regler = function (User $par) use ($quoi): void {
            $ligne = $this->echeance($this->bail(), $quoi === 'caution' ? LeasePaymentType::Deposit : LeasePaymentType::Rent, $quoi === 'penalite'
                ? ['late_fee_amount' => 10_000, 'late_fee_applied_at' => '2026-12-08', 'status' => PaymentStatus::Late] : []);
            $this->en($par)->postJson("/api/lease-payments/{$ligne->id}".($quoi === 'penalite' ? '/late-fee' : '').'/mark-paid', ['payment_method' => 'cash'])->assertOk();
        };

        $regler($this->agent);
        $this->assertSame([], self::avises(NotificationCode::LeasePaymentReceivedByLandlord));
        $recus = [NotificationCode::LeasePaymentReceivedLandlord, NotificationCode::LeaseDepositReceivedLandlord];
        $this->assertSame($quoi === 'penalite' ? [] : [$this->landlord->id], self::avises(...$recus));

        $regler($this->landlord);
        $this->assertSame([$this->agent->id], self::avises(NotificationCode::LeasePaymentReceivedByLandlord));
        $this->assertClocheEtEmail($this->agent, NotificationCode::LeasePaymentReceivedByLandlord);
        $avis = AppNotification::query()->where('code', 'lease_payment.received_by_landlord')->sole();
        $this->assertSame($quoi === 'penalite' ? '10000.00' : '200000.00', $avis->params['amount']['amount']);
        $this->assertStringContainsString($this->property->title, $avis->body);
        // P351.09 — il n'a pas reçu l'avis de sa propre saisie ; le locataire garde le sien, à chaque fois.
        $this->assertCount($quoi === 'penalite' ? 0 : 1, self::avises(...$recus));
        $this->assertCount($quoi === 'penalite' ? 0 : 2, self::avises(NotificationCode::LeasePaymentRecorded));
    }

    public function test_sans_agent_au_bail_ce_sont_les_administrateurs(): void
    {
        $ligne = $this->echeance($this->bail(['agent_id' => null]));
        $this->en($this->landlord)->postJson("/api/lease-payments/{$ligne->id}/mark-paid", ['payment_method' => 'cash'])->assertOk();

        $this->assertSame([$this->admin->id], self::avises(NotificationCode::LeasePaymentReceivedByLandlord));
    }

    private function acompteDe(User $par): BookingPayment
    {
        $sejour = $this->bookingOfClient(['status' => BookingStatus::Confirmed, 'confirmed_at' => now(), 'currency' => Currency::XOF, 'total_amount' => 100_000]);

        return BookingPayment::query()->findOrFail($this->en($par)->postJson("/api/bookings/{$sejour->id}/payments", [
            'amount' => 30_000, 'payment_type' => BookingPaymentType::Deposit->value, 'payment_method' => 'cash',
        ])->assertCreated()->json('data.id'));
    }

    public function test_un_acompte_recu_puis_rendu_par_le_bailleur_s_annonce_a_l_agent(): void
    {
        $this->acompteDe($this->agent);
        $this->assertSame([], self::avises(NotificationCode::BookingPaymentReceivedByLandlord));

        $acompte = $this->acompteDe($this->landlord);
        $this->assertSame([$this->agent->id], self::avises(NotificationCode::BookingPaymentReceivedByLandlord));

        $this->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => 30_000, 'returned_by' => 'landlord'])->assertOk();
        $this->assertSame([$this->agent->id], self::avises(NotificationCode::BookingPaymentReturnedByLandlord));
        $this->assertSame([], self::avises(NotificationCode::BookingPaymentRefundedLandlord), 'jamais l’avis de son propre geste');
        $this->assertSame([$this->client->id], self::avises(NotificationCode::BookingPaymentRefunded));
    }

    public function test_un_acompte_rembourse_par_l_agent_ou_le_fournisseur_avertit_le_bailleur(): void
    {
        $this->agency->forceFill(['is_verified' => true])->save();
        $acompte = $this->acompteDe($this->admin);
        $this->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => 10_000])->assertOk();
        $this->assertSame([$this->landlord->id], self::avises(NotificationCode::BookingPaymentRefundedLandlord));
        $this->assertSame([], self::avises(NotificationCode::BookingPaymentReturnedByLandlord));

        event(new BookingPaymentRefunded($acompte->id, 5_000));
        $this->assertCount(2, self::avises(NotificationCode::BookingPaymentRefundedLandlord), 'le fournisseur n’a pas d’auteur');
    }

    public function test_la_saisie_du_bailleur_annulee_par_un_autre_lui_revient(): void
    {
        $loyer = $this->echeance($this->bail(), champs: ['late_fee_amount' => 10_000, 'late_fee_applied_at' => '2026-12-08', 'status' => PaymentStatus::Late]);
        $this->en($this->landlord)->postJson("/api/lease-payments/{$loyer->id}/mark-paid", ['payment_method' => 'cash'])->assertOk();
        $this->postJson("/api/lease-payments/{$loyer->id}/late-fee/mark-paid", ['payment_method' => 'cash'])->assertOk();
        $acompte = $this->acompteDe($this->landlord);

        $this->en($this->admin)->postJson("/api/lease-payments/{$loyer->id}/late-fee/annul", ['reason' => 'Saisi par erreur.'])->assertOk();
        $this->assertSame([$this->landlord->id], self::avises(NotificationCode::LeasePaymentAnnulledLandlord));
        $this->postJson("/api/lease-payments/{$loyer->id}/annul", ['reason' => 'Saisi par erreur.'])->assertOk();
        $this->assertSame([$this->landlord->id, $this->landlord->id], self::avises(NotificationCode::LeasePaymentAnnulledLandlord));
        $this->postJson("/api/booking-payments/{$acompte->id}/annul", ['reason' => 'Saisi par erreur.'])->assertOk();
        $this->assertSame([$this->landlord->id], self::avises(NotificationCode::BookingPaymentAnnulledLandlord));
    }

    /** TCK-4090 (P355.08) — la pénalité saisie par l'agence lui avait été annoncée : l'annulation la dément. */
    public function test_la_penalite_saisie_par_l_agence_puis_annulee_est_dementie_au_bailleur(): void
    {
        $loyer = $this->echeance($this->bail(), champs: ['late_fee_amount' => 10_000, 'late_fee_applied_at' => '2026-12-08', 'status' => PaymentStatus::Late]);
        $this->en($this->admin)->postJson("/api/lease-payments/{$loyer->id}/late-fee/mark-paid", ['payment_method' => 'cash'])->assertOk();
        $this->assertSame([$this->landlord->id], self::avises(NotificationCode::LeasePaymentLateFeeReceivedLandlord));

        $this->postJson("/api/lease-payments/{$loyer->id}/late-fee/annul", ['reason' => 'Saisi par erreur.'])->assertOk();
        $this->assertSame([$this->landlord->id], self::avises(NotificationCode::LeasePaymentAnnulledLandlord));
    }

    /* ─── P351.05 : la réservation tranchée ─── */

    #[TestWith(['confirm', NotificationCode::BookingConfirmedStakeholder])]
    #[TestWith(['reject', NotificationCode::BookingRejectedStakeholder])]
    public function test_la_decision_sur_une_demande_avertit_l_autre_partie(string $geste, NotificationCode $code): void
    {
        foreach ([[$this->landlord, $this->agent], [$this->agent, $this->landlord]] as [$auteur, $averti]) {
            AppNotification::query()->delete();
            $demande = $this->bookingOfClient(['status' => BookingStatus::Pending, 'start_date' => '2027-0'.($auteur->is($this->agent) ? 2 : 3).'-01', 'end_date' => '2027-0'.($auteur->is($this->agent) ? 2 : 3).'-05']);
            $this->en($auteur)->postJson("/api/bookings/{$demande->id}/{$geste}", $geste === 'reject' ? ['reason_code' => 'dates_unavailable', 'message' => 'Une précision pour le client.'] : [])->assertOk();

            $this->assertSame([$averti->id], self::avises($code));
            $this->assertClocheEtEmail($averti, $code);
            $avis = AppNotification::query()->where('code', $code->value)->sole();
            $this->assertStringContainsString($demande->reference_number, $avis->body);
            $this->assertSame($geste === 'reject', str_contains($avis->body, __('bookings.rejection_reasons.dates_unavailable', [], $averti->preferred_language ?: 'fr')));
            $this->assertStringNotContainsString('Une précision', $avis->body);
        }
    }

    public function test_un_refus_sans_motif_ne_laisse_pas_de_tiret(): void
    {
        $demande = $this->bookingOfClient(['status' => BookingStatus::Pending]);
        $this->en($this->landlord)->postJson("/api/bookings/{$demande->id}/reject", ['reason_code' => 'other'])->assertOk();

        $this->assertStringNotContainsString('—', AppNotification::query()->where('code', 'booking.rejected_stakeholder')->sole()->body);
    }

    /* ─── P351.06 : loyer révisé, bail renouvelé ─── */

    public function test_le_loyer_revise_s_annonce_a_l_agence_jamais_a_l_auteur(): void
    {
        $reviser = fn (User $par, Lease $bail) => $this->en($par)->patchJson("/api/leases/{$bail->id}/rent", ['new_rent' => 205_000, 'effective_date' => '2027-01-01', 'reason' => 'Révision annuelle'])->assertOk();

        $reviser($this->agent, $this->bail());
        $this->assertSame([], self::avises(NotificationCode::LeaseRentReviewedAgency));

        $reviser($this->landlord, $this->bail());
        $this->assertSame([$this->agent->id], self::avises(NotificationCode::LeaseRentReviewedAgency));
        $avis = AppNotification::query()->where('code', 'lease.rent_reviewed_agency')->sole();
        $this->assertSame(['200000.00', '205000.00', '2027-01-01'], [$avis->params['old']['amount'], $avis->params['new']['amount'], $avis->params['effective_date']]);

        AppNotification::query()->delete();
        $reviser($this->landlord, $this->bail(['agent_id' => null]));
        $this->assertSame([$this->admin->id], self::avises(NotificationCode::LeaseRentReviewedAgency));
    }

    private function renouveler(User $par, Lease $bail): Lease
    {
        return Lease::query()->findOrFail($this->en($par)->postJson("/api/leases/{$bail->id}/renew", ['monthly_rent' => 210_000, 'end_date' => '2027-12-31'])->assertCreated()->json('data.id'));
    }

    public function test_le_bail_renouvele_s_annonce_a_l_agence(): void
    {
        $this->renouveler($this->agent, $bail = $this->bail());
        $this->assertSame([], self::avises(NotificationCode::LeaseRenewedAgency));
        Lease::query()->where('property_id', $this->property->id)->update(['status' => LeaseStatus::Terminated]);

        $enfant = $this->renouveler($this->landlord, $this->bail());
        $this->assertSame([$this->agent->id], self::avises(NotificationCode::LeaseRenewedAgency));
        $avis = AppNotification::query()->where('code', 'lease.renewed_agency')->sole();
        $this->assertSame([$enfant->id, '200000.00', '210000.00'], [$avis->target['id'], $avis->params['old']['amount'], $avis->params['new']['amount']]);
    }

    public function test_un_renouvellement_a_signer_attend_son_activation(): void
    {
        Setting::query()->create(['key' => 'lease.require_signature', 'value' => true]);
        $enfant = $this->renouveler($this->landlord, $this->bail());
        $this->assertSame(LeaseStatus::PendingSignature, $enfant->status);
        $this->assertSame([], self::avises(NotificationCode::LeaseRenewedAgency));

        $this->activer($enfant, $this->landlord);
        $this->assertSame([$this->agent->id], self::avises(NotificationCode::LeaseRenewedAgency));
    }

    /* ─── P351.07 : la commission d'un bail ouvert par le bailleur ─── */

    private function activer(Lease $bail, User $par): void
    {
        Storage::fake(config('media-library.disk_name'));
        $this->en($par)->post("/api/leases/{$bail->id}/activate", ['contract' => UploadedFile::fake()->create('bail.pdf', 120, 'application/pdf')], ['Accept' => 'application/json'])->assertOk();
    }

    private function creer(User $par): Lease
    {
        // Le bailleur loue au client d'une de ses réservations.
        $this->bookingOfClient(['customer_id' => $this->locataire->id, 'status' => BookingStatus::Completed]);

        return Lease::query()->findOrFail($this->en($par)->postJson('/api/leases', [
            'property_id' => $this->property->id, 'tenant_id' => $this->locataire->id, 'type' => 'residential_rent',
            'start_date' => '2027-01-01', 'end_date' => '2027-12-31', 'monthly_rent' => 300_000,
        ])->assertCreated()->json('data.id'));
    }

    public function test_un_bail_cree_puis_active_par_le_bailleur_se_complete_une_fois(): void
    {
        AgentProfile::query()->where('user_id', $this->agent->id)->update(['commission_rate' => 30]);
        $bail = $this->creer($this->landlord);
        $this->assertSame([$this->admin->id], self::avises(NotificationCode::LeaseCreatedByLandlord));
        $this->activer($bail, $this->landlord);
        $this->assertSame(0, CommissionEntry::query()->count());
        $gestes = fn (User $qui): bool => $this->en($qui)->getJson("/api/leases/{$bail->id}")->assertOk()->json('data.abilities.complete_commission');
        $this->assertSame([true, false, false], array_map($gestes, [$this->admin, $this->agent, $this->landlord]));

        $termes = ['agent_id' => $this->agent->id, 'commission_amount' => 100_000];
        foreach ([$this->agent, $this->landlord] as $refuse) {
            $this->en($refuse)->patchJson("/api/leases/{$bail->id}", $termes)->assertForbidden()->assertJsonPath('code', 'lease.commission_forbidden');
        }
        // Sans montant, aucune ligne ne naîtrait : la seule saisie ne se perd pas.
        $this->en($this->admin)->patchJson("/api/leases/{$bail->id}", ['agent_id' => $this->agent->id])->assertStatus(422)->assertJsonPath('code', 'lease.commission_locked');
        $this->patchJson("/api/leases/{$bail->id}", $termes)->assertOk();
        $ligne = CommissionEntry::query()->sole();
        $this->assertSame([$this->agent->id, 30_000], [(int) $ligne->beneficiary_id, (int) $ligne->amount]);

        $this->patchJson("/api/leases/{$bail->id}", ['commission_amount' => 200_000])->assertStatus(422)->assertJsonPath('code', 'lease.commission_locked');
        $this->assertFalse($gestes($this->admin));
        $this->assertSame(1, CommissionEntry::query()->count());
    }

    public function test_un_bail_active_par_le_personnel_reste_ferme(): void
    {
        $bail = $this->creer($this->admin);
        $this->assertSame([], self::avises(NotificationCode::LeaseCreatedByLandlord));
        $bail->forceFill(['agent_id' => null])->save();
        $this->activer($bail, $this->admin);

        $this->patchJson("/api/leases/{$bail->id}", ['agent_id' => $this->agent->id, 'commission_amount' => 100_000])
            ->assertStatus(422)->assertJsonPath('code', 'lease.commission_locked');
    }

    /* ─── P351.08 : l'intervention ─── */

    public function test_le_bailleur_qui_confie_ou_retire_avertit_l_equipe(): void
    {
        $prestataires = [$this->providerFor($this->agency), $this->providerFor($this->agency)];
        $equipe = [$this->agent->id, $this->admin->id];
        sort($equipe);
        $codes = [NotificationCode::MaintenanceAssignedByOwner, NotificationCode::MaintenanceUnassignedByOwner];
        foreach ([[$this->agent, []], [$this->landlord, $equipe]] as [$auteur, $avertis]) {
            $mr = MaintenanceRequest::factory()->create(['property_id' => $this->property->id, 'requester_id' => $this->client->id, 'assigned_to' => null, 'status' => MaintenanceStatus::Open, 'title' => 'Fuite']);
            foreach ([[$prestataires[0]->id, $codes[0]], [$prestataires[1]->id, $codes[0]], [null, $codes[1]]] as [$a, $code]) {
                AppNotification::query()->delete();
                $this->en($auteur)->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $a])->assertOk();
                $this->assertSame($avertis, self::avises($code));
                $this->assertSame($avertis, self::avises(...$codes), 'un seul avis par geste');
            }
        }
        $this->assertClocheEtEmail($this->agent, $codes[0]);
    }
}
