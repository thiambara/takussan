<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Agency;
use App\Models\AgencyUpgradeRequest;
use App\Models\BookingPayment;
use App\Models\ConversationReport;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\PrivacyRequestStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\RadarListingStage;
use App\Models\Enums\ReferentialStatus;
use App\Models\GeoNeighborhood;
use App\Models\IntegrationWebhookLog;
use App\Models\KycDossier;
use App\Models\PlatformPayout;
use App\Models\PrivacyRequest;
use App\Models\Property;
use App\Models\RadarListing;
use App\Models\RadarOutreach;
use App\Models\Tag;
use App\Models\User;
use App\Services\Admin\ConsoleHome\Queues\ConsoleQueue;
use App\Services\Admin\ConsoleHome\Queues\ConversationReportsQueue;
use App\Services\Admin\ConsoleHome\Queues\FailedJobsQueue;
use App\Services\Admin\ConsoleHome\Queues\KycQueue;
use App\Services\Admin\ConsoleHome\Queues\ModerationQueue;
use App\Services\Admin\ConsoleHome\Queues\PaymentsFailedQueue;
use App\Services\Admin\ConsoleHome\Queues\PayoutsToApproveQueue;
use App\Services\Admin\ConsoleHome\Queues\PrivacyRequestsQueue;
use App\Services\Admin\ConsoleHome\Queues\ProposalsQueue;
use App\Services\Admin\ConsoleHome\Queues\QueueMeasure;
use App\Services\Admin\ConsoleHome\Queues\RadarFollowUpsQueue;
use App\Services\Admin\ConsoleHome\Queues\UpgradeRequestsQueue;
use App\Services\Admin\ConsoleHome\Queues\WebhooksUnmatchedQueue;
use App\Support\Plateforme\ConsoleCourante;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3038 — chaque file de « À traiter » sur un jeu connu : son compte (celui de la page de destination), son plus
 * ancien, son échéance ou son montant, son urgence.
 */
class ConsoleHomeQueuesTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    private User $super;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-03 14:00:00');
        $this->super = $this->operateur(PlatformProfileLevel::SuperAdmin);
    }

    public function test_demandes_de_droits_ouvertes_et_echeance_proche(): void
    {
        $this->demande(now()->subDays(26));
        $this->demande(now()->subDays(2));
        $this->demande(now()->subDays(29), PrivacyRequestStatus::Answered);

        $m = $this->mesurer(PrivacyRequestsQueue::class);

        // TCK-3089 (décision 6a) : seules les demandes OUVERTES à échéance sous 7 jours comptent — celle reçue il y a
        // 26 jours (échéance dans 4) ; celle d'il y a 2 jours (échéance dans 28) attend, la répondue sort.
        $this->assertSame(1, $m->count);
        $this->assertSame(QueueMeasure::DEADLINE, $m->urgency);
        $this->assertSame('2026-11-07T14:00:00+00:00', $m->oldestAt);
        $this->assertNotNull($m->dueAt);
    }

    public function test_demandes_de_droits_sans_echeance_proche(): void
    {
        $this->demande(now()->subDay());

        $this->assertSame(QueueMeasure::NORMAL, $this->mesurer(PrivacyRequestsQueue::class)->urgency);
    }

    public function test_kyc_deposes_seulement_et_haute_au_dela_de_48_heures(): void
    {
        $this->kyc(KycDossierStatus::Submitted, now()->subHours(50));
        $this->kyc(KycDossierStatus::Verified, now()->subDays(10));

        $m = $this->mesurer(KycQueue::class);
        $this->assertSame(1, $m->count);
        $this->assertSame(QueueMeasure::HIGH, $m->urgency);

        KycDossier::query()->update(['submitted_at' => now()->subHours(10)]);
        $this->assertSame(QueueMeasure::NORMAL, $this->mesurer(KycQueue::class)->urgency);
    }

    public function test_paiements_en_echec_de_la_fenetre_avec_montant(): void
    {
        BookingPayment::factory()->create(['status' => PaymentStatus::Failed, 'amount' => 137500]);
        BookingPayment::factory()->create(['status' => PaymentStatus::Failed, 'amount' => 275000]);
        $ancien = BookingPayment::factory()->create(['status' => PaymentStatus::Failed, 'amount' => 1000]);
        DB::table('booking_payments')->where('id', $ancien->id)->update(['updated_at' => now()->subDays(40)]);

        $m = $this->mesurer(PaymentsFailedQueue::class);

        $this->assertSame(2, $m->count);
        $this->assertSame('412500.00', $m->amount);
        $this->assertSame([], $m->otherCurrencies);
        $this->assertSame(QueueMeasure::HIGH, $m->urgency);
    }

    /** P328.04 (TCK-3854) — 1 000 € et 50 000 F font deux montants, jamais 51 000. */
    public function test_paiements_en_echec_un_montant_par_devise(): void
    {
        BookingPayment::factory()->create(['status' => PaymentStatus::Failed, 'amount' => 1000, 'currency' => 'EUR']);
        BookingPayment::factory()->create(['status' => PaymentStatus::Failed, 'amount' => 50000]);

        $m = $this->mesurer(PaymentsFailedQueue::class);

        $this->assertSame(2, $m->count);
        $this->assertSame('50000.00', $m->amount);
        $this->assertSame([['currency' => 'EUR', 'amount' => '1000.00']], $m->otherCurrencies);
    }

    public function test_webhooks_non_apparies(): void
    {
        $log = fn (int $matched) => IntegrationWebhookLog::query()->create([
            'provider' => 'wave', 'direction' => 'incoming', 'channel' => IntegrationWebhookLog::CHANNEL_PAYMENT,
            'status' => IntegrationWebhookLog::STATUS_PROCESSED, 'matched_count' => $matched, 'payload' => [],
        ]);
        $log(0);
        $log(1);

        $this->assertSame(1, $this->mesurer(WebhooksUnmatchedQueue::class)->count);
    }

    public function test_reversements_de_periode_close_a_approuver(): void
    {
        $octobre = ['period_start' => '2026-10-01', 'period_end' => '2026-10-31'];
        PlatformPayout::factory()->count(2)->create($octobre + ['net_amount' => 1_000_000]);
        PlatformPayout::factory()->create($octobre + ['net_amount' => 5_000])->update(['status' => 'approved']);
        PlatformPayout::factory()->create(['period_start' => '2026-12-01', 'period_end' => '2026-12-31']);

        $m = $this->mesurer(PayoutsToApproveQueue::class);

        $this->assertSame(2, $m->count);
        $this->assertSame('2000000.00', $m->amount);
        $this->assertSame([], $m->otherCurrencies);
        $this->assertSame(['agencies' => 2, 'period' => '2026-10'], $m->detail);
    }

    /** P328.04 (TCK-3854) — un reversement de 1 000 € et un de 50 000 F font deux montants, jamais 51 000. */
    public function test_reversements_a_approuver_un_montant_par_devise(): void
    {
        $octobre = ['period_start' => '2026-10-01', 'period_end' => '2026-10-31'];
        PlatformPayout::factory()->create($octobre + ['net_amount' => 1_000, 'currency' => 'EUR']);
        PlatformPayout::factory()->create($octobre + ['net_amount' => 50_000]);

        $m = $this->mesurer(PayoutsToApproveQueue::class);

        $this->assertSame(2, $m->count);
        $this->assertSame('50000.00', $m->amount);
        $this->assertSame([['currency' => 'EUR', 'amount' => '1000.00']], $m->otherCurrencies);
        $this->assertSame(['agencies' => 2, 'period' => '2026-10'], $m->detail);
    }

    public function test_passages_en_agence_en_attente(): void
    {
        AgencyUpgradeRequest::factory()->pending()->create(['submitted_at' => now()->subDay()]);
        AgencyUpgradeRequest::factory()->approved()->create();

        $m = $this->mesurer(UpgradeRequestsQueue::class);
        $this->assertSame(1, $m->count);
        $this->assertSame('2026-12-02T14:00:00+00:00', $m->oldestAt);
    }

    public function test_moderation_ventilee_et_lue_par_le_support(): void
    {
        Property::factory()->create(['status' => PropertyStatus::PendingReview]);

        $m = $this->mesurer(ModerationQueue::class);
        $this->assertSame(1, $m->count);
        $this->assertSame(['properties' => 1, 'reviews' => 0], $m->detail);
        $this->assertSame(QueueMeasure::NORMAL, $m->urgency);

        $support = $this->operateur(PlatformProfileLevel::Support);
        $this->assertSame(QueueMeasure::LOW, ConsoleCourante::pendant(fn () => app(ModerationQueue::class)->measure($support, now())->urgency));
    }

    public function test_signalements_de_conversation_ouverts(): void
    {
        ConversationReport::factory()->create();
        ConversationReport::factory()->create(['handled_at' => now()]);

        $m = $this->mesurer(ConversationReportsQueue::class);
        $this->assertSame(1, $m->count);
        $this->assertNotNull($m->oldestAt);
    }

    public function test_propositions_quartiers_et_equipements(): void
    {
        Tag::factory()->count(3)->create(['type' => 'amenity', 'status' => ReferentialStatus::Pending]);
        GeoNeighborhood::factory()->count(5)->pending($this->super)->create();

        $m = $this->mesurer(ProposalsQueue::class);
        $this->assertSame(8, $m->count);
        $this->assertSame(['neighborhoods' => 5, 'amenities' => 3], $m->detail);
        $this->assertSame(QueueMeasure::LOW, $m->urgency);
    }

    public function test_taches_en_echec_haute_dans_l_heure(): void
    {
        $this->echec(now()->subHours(3));
        $this->assertSame(QueueMeasure::NORMAL, $this->mesurer(FailedJobsQueue::class)->urgency);

        $this->echec(now()->subMinutes(10));
        $m = $this->mesurer(FailedJobsQueue::class);
        $this->assertSame(2, $m->count);
        $this->assertSame(QueueMeasure::HIGH, $m->urgency);
    }

    public function test_relances_radar_dues(): void
    {
        $listing = RadarListing::factory()->reviewed()->create(['stage' => RadarListingStage::Contacted]);
        RadarOutreach::factory()->withListings($listing)->create(['sent_at' => now()->subDays(30)]);

        $m = $this->mesurer(RadarFollowUpsQueue::class);
        $this->assertSame(1, $m->count);
        $this->assertSame(QueueMeasure::HIGH, $m->urgency);
    }

    /** @param  class-string<ConsoleQueue>  $file */
    private function mesurer(string $file): QueueMeasure
    {
        // ADR-0144 — ces files ne se mesurent que pour la console (`/api/admin/home`) : hors requête, l'enrobage le dit.
        return ConsoleCourante::pendant(fn () => app($file)->measure($this->super, now()));
    }

    private function demande(mixed $recueLe, PrivacyRequestStatus $statut = PrivacyRequestStatus::Received): void
    {
        PrivacyRequest::query()->create(['type' => 'access', 'channel' => 'email', 'requester_name' => 'X', 'received_at' => $recueLe])
            ->forceFill(['status' => $statut])->saveQuietly();
    }

    private function kyc(KycDossierStatus $statut, mixed $deposeLe): void
    {
        KycDossier::query()->create(['subject_type' => Agency::class, 'subject_id' => Agency::factory()->create()->id, 'status' => $statut, 'submitted_at' => $deposeLe]);
    }

    private function echec(mixed $quand): void
    {
        DB::table('failed_jobs')->insert(['uuid' => (string) str()->uuid(), 'connection' => 'redis', 'queue' => 'default', 'payload' => '{}', 'exception' => 'x', 'failed_at' => $quand]);
    }
}
