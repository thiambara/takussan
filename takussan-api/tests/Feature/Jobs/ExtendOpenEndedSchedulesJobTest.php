<?php

namespace Tests\Feature\Jobs;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\Lease\ExtendOpenEndedSchedulesJob;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentFrequency;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Services\Lease\LoyersManquants;
use App\Services\Lease\RentReviewService;
use App\Services\Model\LeaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use RuntimeException;
use Tests\TestCase;

/**
 * P299.03 (TCK-3627 ; ADR-0039, amendement du 2026-12-25) — un bail sans date de fin s'arrêtait à douze loyers : au
 * treizième mois, plus d'échéance, ni relance, ni impayé.
 */
class ExtendOpenEndedSchedulesJobTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $this->admin->id, 'agency_id' => $this->agence->id]);
    }

    /**
     * Un bail sans fin commencé le 1er juin 2025, avec les douze loyers de son activation : juin 2025 à mai 2026.
     *
     * @param  array<string, mixed>  $attributs
     */
    private function bail(array $attributs = []): Lease
    {
        $this->travelTo('2025-06-01 10:00:00');
        $bail = Lease::factory()->active()->create($attributs + [
            'agency_id' => $this->agence->id, 'start_date' => '2025-06-01', 'end_date' => null, 'payment_day' => 5,
            'monthly_rent' => 100_000, 'monthly_charges' => 0, 'deposit_amount' => 0,
        ]);
        app(LeaseService::class)->generateScheduleIfMissing($bail);

        return $bail;
    }

    private function passer(string $instant): int
    {
        $this->travelTo($instant);

        return app()->call([new ExtendOpenEndedSchedulesJob, 'handle']);
    }

    /** @return array<string, int> date d'échéance => montant */
    private function loyers(Lease $bail, string $depuis, LeasePaymentType $type = LeasePaymentType::Rent): array
    {
        return LeasePayment::query()->where('lease_id', $bail->id)->where('payment_type', $type->value)
            ->where('due_date', '>=', $depuis)->orderBy('due_date')->get()
            ->mapWithKeys(fn (LeasePayment $l): array => [$l->due_date->toDateString() => (int) $l->amount])->all();
    }

    private function avis(User $lecteur)
    {
        return AppNotification::query()->where('user_id', $lecteur->id)->where('code', NotificationCode::LeaseScheduleGap->value)->get();
    }

    public function test_au_onzieme_mois_le_treizieme_loyer_existe(): void
    {
        $bail = $this->bail();
        $this->assertArrayNotHasKey('2026-06-05', $this->loyers($bail, '2026-05-01'));

        $this->passer('2026-04-10 03:20:00');

        $loyers = $this->loyers($bail, '2026-04-11');
        $this->assertSame(['2026-05-05', '2026-06-05'], array_slice(array_keys($loyers), 0, 2));
        $this->assertCount(12, $loyers, 'douze mois de loyers à venir');
        $this->assertSame('2027-04-05', array_key_last($loyers));
        $treizieme = LeasePayment::query()->where('lease_id', $bail->id)->whereDate('due_date', '2026-06-05')->sole();
        $this->assertSame(PaymentStatus::Pending, $treizieme->status);
        $this->assertSame(['2026-06-01', '2026-06-30'], [$treizieme->period_start->toDateString(), $treizieme->period_end->toDateString()]);
        $this->assertSame((int) $bail->tenant_id, (int) $treizieme->payer_id);
        $this->assertCount(0, $this->avis($this->admin));
    }

    public function test_deux_passages_ecrivent_une_echeance_par_mois(): void
    {
        $bail = $this->bail();
        $this->assertSame(11, $this->passer('2026-04-10 03:20:00'));
        $this->assertSame(0, $this->passer('2026-04-11 03:20:00'));
        $this->assertSame(1, $this->passer('2026-05-10 03:20:00'));

        $mois = LeasePayment::query()->where('lease_id', $bail->id)->pluck('period_start')->map->toDateString();
        $this->assertSame($mois->unique()->count(), $mois->count());
    }

    public function test_un_bail_a_court_reprend_au_mois_courant_et_le_trou_est_signale_une_fois(): void
    {
        $bail = $this->bail();

        $this->passer('2026-12-10 03:20:00');

        $loyers = $this->loyers($bail, '2026-05-06');
        // Le loyer de décembre était dû le 5 : écrit le 10, il est dû ce jour-là, jamais avant d'avoir été demandé.
        $this->assertSame(['2026-12-10', '2027-01-05'], array_slice(array_keys($loyers), 0, 2));
        $this->assertSame(0, LeasePayment::query()->where('lease_id', $bail->id)->whereBetween('period_start', ['2026-06-01', '2026-11-30'])->count());
        $this->assertEquals(['count' => 6, 'from' => '2026-06', 'to' => '2026-11'], array_intersect_key(
            $this->avis($this->admin)->sole()->params, ['count' => 0, 'from' => 0, 'to' => 0],
        ));

        $this->passer('2026-12-11 03:20:00');
        $this->passer('2027-01-10 03:20:00');
        $this->assertCount(1, $this->avis($this->admin));
        $this->assertCount(0, $this->avis($bail->landlord), 'le bailleur a son agence');
    }

    /** L'agence qui a saisi à la main le mois courant n'a pas saisi ceux qui le précèdent. */
    public function test_un_trou_avant_un_loyer_saisi_a_la_main_est_signale_aussi(): void
    {
        $bail = $this->bail();
        LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Rent, 'due_date' => '2026-08-05',
            'period_start' => '2026-08-01', 'period_end' => '2026-08-31',
        ]);

        $this->passer('2026-08-10 03:20:00');

        $this->assertSame(['2026-08-05', '2026-09-05'], array_slice(array_keys($this->loyers($bail, '2026-05-06')), 0, 2));
        $this->assertSame(['2026-06', '2026-07'], [$this->avis($this->admin)->sole()->params['from'], $this->avis($this->admin)->sole()->params['to']]);
    }

    public function test_un_loyer_annule_par_l_agence_n_est_ni_recree_ni_signale(): void
    {
        $bail = $this->bail();
        LeasePayment::query()->where('lease_id', $bail->id)->whereDate('due_date', '>=', '2026-04-01')->update(['status' => PaymentStatus::Cancelled->value]);

        $this->passer('2026-06-10 03:20:00');

        $this->assertSame(1, LeasePayment::query()->where('lease_id', $bail->id)->whereDate('period_start', '2026-04-01')->count());
        $this->assertCount(0, $this->avis($this->admin));
    }

    public function test_un_preavis_n_ecrit_rien_au_dela_de_la_fin_effective(): void
    {
        $bail = $this->bail();
        $bail->forceFill(['status' => LeaseStatus::Terminating, 'early_termination_effective_date' => '2026-07-20'])->save();

        $this->passer('2026-04-10 03:20:00');

        $this->assertSame(['2026-06-05', '2026-07-05'], array_keys($this->loyers($bail, '2026-05-06')));
    }

    public function test_les_termes_en_vigueur_revision_et_charges_comprises(): void
    {
        $bail = $this->bail(['monthly_charges' => 10_000]);
        $this->travelTo('2026-03-10 10:00:00');
        app(RentReviewService::class)->review($bail, $this->admin, ['new_rent' => 110_000, 'reason' => 'révision annuelle', 'effective_date' => '2026-08-01']);

        $this->passer('2026-04-10 03:20:00');

        $loyers = $this->loyers($bail, '2026-06-01');
        $this->assertSame([100_000, 100_000, 110_000], [$loyers['2026-06-05'], $loyers['2026-07-05'], $loyers['2026-08-05']]);
        $this->assertSame(array_fill_keys(array_keys($loyers), 10_000), $this->loyers($bail, '2026-06-01', LeasePaymentType::Charges));
    }

    public function test_un_trimestre_entame_ne_facture_que_ses_mois_restants(): void
    {
        $bail = $this->bail(['payment_frequency' => PaymentFrequency::Quarterly]);
        LeasePayment::query()->where('lease_id', $bail->id)->whereDate('period_start', '>=', '2026-06-01')->forceDelete();

        $this->passer('2026-10-02 03:20:00');

        $suite = $this->loyers($bail, '2026-06-01');
        $this->assertSame(['2026-10-05' => 200_000, '2026-12-05' => 300_000], array_slice($suite, 0, 2));
        $this->assertSame(['2026-06', '2026-09'], [$this->avis($this->admin)->sole()->params['from'], $this->avis($this->admin)->sole()->params['to']]);
    }

    public function test_les_autres_baux_ne_bougent_pas(): void
    {
        foreach ([['end_date' => '2026-05-31'], ['status' => LeaseStatus::Terminated], ['type' => LeaseType::Sale]] as $autre) {
            $this->bail()->forceFill($autre)->save();
        }
        $sansEcheancier = Lease::factory()->active()->create(['agency_id' => $this->agence->id, 'end_date' => null]);

        $this->assertSame(0, $this->passer('2026-12-10 03:20:00'));
        $this->assertSame(0, $sansEcheancier->payments()->count());
        $this->assertCount(0, $this->avis($this->admin));
    }

    public function test_sans_agence_le_trou_est_dit_au_bailleur(): void
    {
        $bail = $this->bail(['agency_id' => null]);

        $this->passer('2026-12-10 03:20:00');

        $this->assertCount(1, $this->avis($bail->landlord));
    }

    public function test_un_bail_en_echec_n_arrete_pas_les_suivants(): void
    {
        [$premier, $second] = [$this->bail(), $this->bail()];
        $enPanne = true;
        LeasePayment::creating(function (LeasePayment $loyer) use ($premier, &$enPanne): void {
            throw_if($enPanne && (int) $loyer->lease_id === $premier->id, new RuntimeException('panne provoquée'));
        });

        try {
            $this->passer('2026-12-10 03:20:00');
            $this->fail('La tâche doit finir en échec.');
        } catch (RuntimeException $e) {
            $this->assertSame('panne provoquée', $e->getMessage());
        }
        $this->assertSame(12, $premier->payments()->count());
        $this->assertGreaterThan(12, $second->payments()->count());
        $this->assertCount(1, $this->avis($this->admin), 'un trou se signale avec la reprise, pas sans elle');

        $enPanne = false;
        $this->passer('2026-12-11 03:20:00');
        $this->assertGreaterThan(12, $premier->payments()->count());
        $this->assertCount(2, $this->avis($this->admin));
    }

    // ── ADR-0152 § 5 (P324.02, TCK-3758) — l'agence émet les mois signalés qu'elle choisit ──────

    public function test_un_mois_signale_s_emet_une_seule_fois_au_loyer_d_alors(): void
    {
        $bail = $this->bail();
        $this->passer('2026-10-10 03:20:00');
        $this->travelTo('2026-10-12 10:00:00');
        // Une révision enregistrée depuis, au 1er novembre : juillet et septembre se demandent à l'ancien loyer.
        app(RentReviewService::class)->review($bail->fresh(), $this->admin, ['new_rent' => 120_000, 'reason' => 'révision annuelle', 'effective_date' => '2026-11-01']);
        $this->actingAs($this->admin, 'sanctum');
        $this->getJson("/api/leases/{$bail->id}")->assertOk()
            ->assertJsonPath('data.abilities.issue_missing_rents', true)
            ->assertJsonPath('data.missing_rent_months', ['2026-06', '2026-07', '2026-08', '2026-09']);

        $this->postJson("/api/leases/{$bail->id}/missing-rents", ['months' => ['2026-07', '2026-09']])->assertOk()->assertJsonPath('data.payments_created', 2);
        $this->postJson("/api/leases/{$bail->id}/missing-rents", ['months' => ['2026-07']])->assertStatus(422)->assertJsonPath('code', 'lease.month_not_missing');

        $juillet = LeasePayment::query()->where('lease_id', $bail->id)->whereDate('period_start', '2026-07-01')->sole();
        $this->assertSame([100_000.0, '2026-07-31', '2026-10-12', PaymentStatus::Pending], [
            (float) $juillet->amount, $juillet->period_end->toDateString(), $juillet->due_date->toDateString(), $juillet->status,
        ]);
        $this->getJson("/api/leases/{$bail->id}")->assertJsonPath('data.missing_rent_months', ['2026-06', '2026-08']);
        $this->assertSame(0, $this->passer('2026-10-13 03:20:00'), 'la tâche ne remet rien et ne signale rien de neuf');
        $this->assertCount(1, $this->avis($this->admin));
    }

    public function test_un_mois_non_signale_ne_s_emet_pas_et_store_reste_ferme_aux_loyers(): void
    {
        $bail = $this->bail();
        $this->passer('2026-10-10 03:20:00');
        $this->actingAs($this->admin, 'sanctum');
        $avant = LeasePayment::query()->where('lease_id', $bail->id)->count();

        // Un mois déjà émis, un mois hors du bail, et un lot dont un seul mois est signalé : rien ne s'écrit.
        foreach ([['2026-05'], ['2025-04'], ['2026-07', '2026-10']] as $mois) {
            $this->postJson("/api/leases/{$bail->id}/missing-rents", ['months' => $mois])->assertStatus(422)->assertJsonPath('code', 'lease.month_not_missing');
        }
        $this->postJson("/api/leases/{$bail->id}/payments", [
            'payment_type' => 'rent', 'amount' => 100_000, 'due_date' => '2026-07-05', 'period_start' => '2026-07-01', 'period_end' => '2026-07-31',
        ])->assertStatus(422)->assertJsonPath('code', 'lease_payment.type_from_schedule');

        $this->assertSame($avant, LeasePayment::query()->where('lease_id', $bail->id)->count());
    }

    public function test_un_mois_declare_regle_n_est_ni_signale_ni_emis(): void
    {
        $bail = $this->bail();
        LeasePayment::query()->where('lease_id', $bail->id)->whereDate('period_start', '>=', '2026-01-01')->forceDelete();
        $bail->forceFill(['rent_settled_until' => '2026-08-01', 'settlement_declared_at' => now()])->save();

        $this->passer('2026-10-10 03:20:00');

        $this->assertSame(['2026-09'], LoyersManquants::mois($bail->fresh()));
        $this->assertEquals(['from' => '2026-09', 'to' => '2026-09'], array_intersect_key($this->avis($this->admin)->sole()->params, ['from' => 0, 'to' => 0]));
    }

    public function test_un_etranger_au_bail_n_emet_rien(): void
    {
        $bail = $this->bail();
        $this->passer('2026-10-10 03:20:00');
        $this->actingAs(User::factory()->create(), 'sanctum');

        $this->postJson("/api/leases/{$bail->id}/missing-rents", ['months' => ['2026-07']])->assertForbidden();
    }

    // P393.01 — la révision ne se lisait qu'au journal : purgé à 12 mois, un mois d'avant la révision partait au nouveau loyer.
    public function test_apres_la_purge_du_journal_un_mois_ancien_garde_son_loyer_d_alors(): void
    {
        $bail = $this->bail();
        LeasePayment::query()->where('lease_id', $bail->id)->whereDate('period_start', '2025-09-01')->forceDelete();
        $this->travelTo('2025-11-10 10:00:00');
        app(RentReviewService::class)->review($bail, $this->admin, ['new_rent' => 110_000, 'reason' => 'révision annuelle', 'effective_date' => '2025-12-01']);
        $this->passer('2026-12-10 03:20:00');
        $this->artisan('audit:prune-activity-log')->assertSuccessful();

        $this->actingAs($this->admin, 'sanctum')
            ->postJson("/api/leases/{$bail->id}/missing-rents", ['months' => ['2025-09']])->assertSuccessful();

        $this->assertSame(100_000, (int) LeasePayment::query()->where('lease_id', $bail->id)->whereDate('period_start', '2025-09-01')->sole()->amount);
    }

    // P393.02 — les mois signalés sans loyer disparaissaient avec la ligne du journal, et l'avis repartait au passage suivant.
    public function test_apres_la_purge_du_journal_les_mois_sans_loyer_restent_a_emettre_sans_second_avis(): void
    {
        $bail = $this->bail();
        $this->passer('2026-10-10 03:20:00');
        $mois = LoyersManquants::mois($bail->fresh());
        $this->assertNotSame([], $mois);

        $this->travelTo('2027-11-01 04:00:00');
        $this->artisan('audit:prune-activity-log')->assertSuccessful();

        $this->assertSame($mois, LoyersManquants::mois($bail->fresh()));
        $this->assertSame($mois, LoyersManquants::mois(Lease::query()->whereKey($bail->id)->first(['id'])), 'une lecture partielle les rend aussi');
        $avant = $this->avis($this->admin)->count();
        $this->passer('2026-10-11 03:20:00');
        $this->assertCount($avant, $this->avis($this->admin));
    }
}
