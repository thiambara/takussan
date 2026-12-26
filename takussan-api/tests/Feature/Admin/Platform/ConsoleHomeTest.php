<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Agency;
use App\Models\AgencyUpgradeRequest;
use App\Models\BookingPayment;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformAbility;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\ReferentialStatus;
use App\Models\KycDossier;
use App\Models\PlatformMetricDaily;
use App\Models\PrivacyRequest;
use App\Models\Tag;
use App\Models\User;
use App\Services\Admin\ConsoleHome\ConsoleHomeService;
use App\Services\Admin\ConsoleHome\Queues\ConsoleQueue;
use App\Services\Admin\ConsoleHome\Queues\KycQueue;
use App\Services\Admin\ConsoleHome\Queues\QueueMeasure;
use App\Services\Admin\HealthcheckService;
use Carbon\CarbonInterface;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3038 (ADR-0142 § 6) — `GET /api/admin/console/home` : une section par geste, PRÉSENTE ou OMISE (clé absente,
 * jamais `null` ni 0) selon le niveau ; le tri de « À traiter » ; les noms des actions de l'équipe.
 */
class ConsoleHomeTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    private const SANS_GESTE = ['queues', 'team_actions'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-03 14:00:00');
        $this->sante('ok', []);
    }

    /** AC1 — le `viewer` : santé, alertes, maintenance, « Ce mois » ; ni files ni actions de l'équipe. */
    public function test_le_viewer_n_a_ni_files_ni_actions_de_l_equipe(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);

        $data = $this->getJson('/api/admin/console/home')->assertOk()->json('data');

        foreach (['generated_at', 'health', 'alerts', 'maintenance', 'month'] as $cle) {
            $this->assertArrayHasKey($cle, $data);
        }
        foreach (self::SANS_GESTE as $cle) {
            $this->assertArrayNotHasKey($cle, $data, "« {$cle} » doit être absente, pas vide, pour le viewer.");
        }
    }

    /** AC1 — le `support` : la modération (à lire, `low`) et les relances du Radar, rien d'autre ; pas l'équipe. */
    public function test_le_support_ne_voit_que_la_moderation_et_les_relances(): void
    {
        $this->toutesLesFilesNonVides();
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $data = $this->getJson('/api/admin/console/home')->assertOk()->json('data');

        // TCK-3060 — les réponses à lire et les annonces à relire (`platform.radar.operate`) ; pas les liens qui expirent.
        $this->assertEqualsCanonicalizing(['moderation', 'radar_follow_ups', 'radar_replies', 'radar_to_review'], array_column($data['queues'], 'key'));
        $this->assertSame('low', collect($data['queues'])->firstWhere('key', 'moderation')['urgency']);
        $this->assertArrayNotHasKey('team_actions', $data);
    }

    /** AC1 — le `super_admin` : tout, les onze files comprises. */
    public function test_le_super_admin_recoit_tout(): void
    {
        $this->toutesLesFilesNonVides();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $data = $this->getJson('/api/admin/console/home')->assertOk()->json('data');

        $this->assertEqualsCanonicalizing(
            ['privacy_requests', 'kyc', 'payments_failed', 'webhooks_unmatched', 'payouts_to_approve', 'upgrade_requests',
                'moderation', 'conversation_reports', 'proposals', 'failed_jobs', 'radar_follow_ups',
                // TCK-3060
                'radar_replies', 'radar_to_review', 'radar_claims_expiring'],
            array_column($data['queues'], 'key'),
        );
        $this->assertArrayHasKey('team_actions', $data);
        $this->assertSame('normal', collect($data['queues'])->firstWhere('key', 'moderation')['urgency']);
    }

    /** AC2 — échéance légale dans 4 j > KYC de 3 j > passage d'1 j > 8 propositions. */
    public function test_a_traiter_est_trie_par_urgence_puis_par_anciennete(): void
    {
        PrivacyRequest::query()->create(['type' => 'access', 'channel' => 'email', 'requester_name' => 'X', 'received_at' => now()->subDays(26)]);
        $this->kyc(now()->subDays(3));
        AgencyUpgradeRequest::factory()->pending()->create(['submitted_at' => now()->subDay()]);
        $this->propositions(8);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $files = collect($this->getJson('/api/admin/console/home')->assertOk()->json('data.queues'))
            ->filter(fn (array $f): bool => $f['count'] > 0)->values();

        $this->assertSame(['privacy_requests', 'kyc', 'upgrade_requests', 'proposals'], $files->pluck('key')->all());
        $this->assertSame(['deadline', 'high', 'normal', 'low'], $files->pluck('urgency')->all());
        $this->assertSame(8, $files->last()['count']);
    }

    /** P328.04 (TCK-3854) — les autres devises d'une file partent dans la réponse, et la clé manque sans elles. */
    public function test_une_file_dit_ses_montants_par_devise(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $file = fn (): array => collect($this->getJson('/api/admin/console/home')->assertOk()->json('data.queues'))->firstWhere('key', 'payments_failed');

        BookingPayment::factory()->create(['status' => PaymentStatus::Failed, 'amount' => 50000]);
        $this->assertSame('50000.00', $file()['amount']);
        $this->assertArrayNotHasKey('other_currencies', $file());

        BookingPayment::factory()->create(['status' => PaymentStatus::Failed, 'amount' => 1000, 'currency' => 'EUR']);
        $this->assertSame('50000.00', $file()['amount']);
        $this->assertSame([['currency' => 'EUR', 'amount' => '1000.00']], $file()['other_currencies']);
    }

    /** La règle de tri, seule : à urgence égale, la plus ancienne d'abord ; sans « plus ancien », après. */
    public function test_a_urgence_egale_la_plus_ancienne_d_abord(): void
    {
        $tri = ConsoleHomeService::sort([
            ['key' => 'c', 'urgency' => 'normal', 'oldest_at' => null],
            ['key' => 'b', 'urgency' => 'normal', 'oldest_at' => '2026-12-02T10:00:00+00:00'],
            ['key' => 'a', 'urgency' => 'normal', 'oldest_at' => '2026-11-30T10:00:00+00:00'],
            ['key' => 'd', 'urgency' => 'high', 'oldest_at' => null],
        ]);

        $this->assertSame(['d', 'a', 'b', 'c'], array_column($tri, 'key'));
    }

    /** AC3 — l'auteur et l'objet sont nommés par l'API ; une action d'un compte qui n'est pas opérateur n'y est pas. */
    public function test_les_actions_de_l_equipe_sont_nommees(): void
    {
        $pape = $this->operateur(PlatformProfileLevel::Support, ['first_name' => 'Pape', 'last_name' => 'Ndiaye']);
        $awa = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        activity('Admin')->causedBy($pape)->performedOn($awa)->event('super_admin_account_unlocked')->log('unlock');
        $this->travel(1)->minutes();
        activity('Admin')->causedBy($awa)->performedOn($awa)->event('updated')->log('profil');
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $actions = $this->getJson('/api/admin/console/home')->assertOk()->json('data.team_actions');

        $this->assertCount(1, $actions);
        $this->assertSame(['id' => $pape->id, 'name' => 'Pape Ndiaye'], $actions[0]['causer']);
        $this->assertSame('super_admin_account_unlocked', $actions[0]['event']);
        $this->assertSame(['type' => 'user', 'id' => $awa->id, 'label' => 'Awa Ndiaye'], $actions[0]['subject']);
        $this->assertStringNotContainsString('App\\', json_encode($actions));
    }

    /** AC6 — santé dégradée : la sonde en échec, et l'instant d'entrée dans l'état. */
    public function test_la_sante_degradee_dit_la_sonde_et_depuis_quand(): void
    {
        $this->sante('degraded', ['sms' => 'degraded']);
        // TCK-3071 — « depuis » se dérive du `since` des sondes en faute (seule source, `health:since:<sonde>`).
        $instantane = Cache::get(HealthcheckService::SNAPSHOT_KEY);
        $instantane['sms']['since'] = '2026-12-03T13:50:00+00:00';
        Cache::put(HealthcheckService::SNAPSHOT_KEY, $instantane, 600);
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);

        $this->getJson('/api/admin/console/home')->assertOk()
            ->assertJsonPath('data.health.status', 'degraded')
            ->assertJsonPath('data.health.failing', [['probe' => 'sms', 'status' => 'degraded']])
            ->assertJsonPath('data.health.since', '2026-12-03T13:50:00+00:00')
            ->assertJsonPath('data.health.services_total', 3);
    }

    /** « Ce mois » : la période civile, les montants en chaîne, `previous` lu dans l'instantané du mois précédent. */
    public function test_ce_mois_compare_au_meme_jour_du_mois_precedent(): void
    {
        Agency::factory()->count(2)->create();
        PlatformMetricDaily::query()->create(['date' => '2026-11-03', 'agencies_total' => 1, 'users_total' => 4, 'mrr_amount' => 50000]);
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);

        $mois = $this->getJson('/api/admin/console/home')->assertOk()->json('data.month');

        $this->assertSame('2026-12', $mois['period']);
        $chiffres = collect($mois['figures'])->keyBy('key');
        $this->assertSame(['collected', 'mrr', 'platform_fees', 'agencies', 'properties_published', 'users'], $chiffres->keys()->all());
        $this->assertSame('0.00', $chiffres['collected']['value']);
        $this->assertSame('50000.00', $chiffres['mrr']['previous']);
        $this->assertSame(1, $chiffres['agencies']['previous']);
        $this->assertGreaterThanOrEqual(2, $chiffres['agencies']['value']);
        $this->assertNull($chiffres['properties_published']['previous']);
    }

    /** Une file en panne ne fait pas tomber l'accueil : elle sort indisponible, les autres restent. */
    public function test_une_file_en_panne_sort_indisponible(): void
    {
        $this->app->instance(KycQueue::class, new class implements ConsoleQueue
        {
            public function key(): string
            {
                return 'kyc';
            }

            public function ability(): ?PlatformAbility
            {
                return null;
            }

            public function measure(User $user, CarbonInterface $now): QueueMeasure
            {
                throw new RuntimeException('panne');
            }
        });
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $files = collect($this->getJson('/api/admin/console/home')->assertOk()->json('data.queues'))->keyBy('key');

        $this->assertTrue($files['kyc']['unavailable']);
        $this->assertNull($files['kyc']['count']);
        $this->assertFalse($files['failed_jobs']['unavailable']);
    }

    /**
     * TCK-3089 (AC2, décision 6a) — la file des demandes de droits compte celles qui échoient sous 7 jours OU sont en
     * retard, par le scope `dueWithin(7)` : le nombre affiché est celui que `filter[due_within]=7` liste en cliquant.
     */
    public function test_la_file_des_demandes_de_droits_compte_l_echeance_sous_sept_jours(): void
    {
        config(['privacy.rights_request_deadline_days' => 30]);
        foreach ([26, 32, 18] as $recueIlYA) { // J+4, en retard de 2 j, J+12
            PrivacyRequest::query()->create(['type' => 'access', 'channel' => 'email', 'requester_name' => 'X', 'received_at' => now()->subDays($recueIlYA)]);
        }
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $file = collect($this->getJson('/api/admin/console/home')->assertOk()->json('data.queues'))->firstWhere('key', 'privacy_requests');
        $liste = $this->getJson('/api/admin/privacy-requests?filter[due_within]=7')->assertOk();

        $this->assertSame(2, $file['count']);
        $this->assertSame('deadline', $file['urgency']);
        $this->assertSame(2, $liste->json('meta.total'));
        $this->assertSame(2, $liste->json('meta.counts.urgent_7'));
        // La plus ancienne et l'échéance la plus proche viennent du même ensemble : pas de la demande à J+12.
        $this->assertSame(now()->subDays(32)->toIso8601String(), $file['oldest_at']);
    }

    /** Hors console : aucun accès. */
    public function test_un_compte_sans_profil_plateforme_est_refuse(): void
    {
        $this->actingAsRole('agency_admin');

        $this->getJson('/api/admin/console/home')->assertForbidden();
    }

    /** @param  array<string,string>  $failing */
    private function sante(string $status, array $failing): void
    {
        $snapshot = ['db' => ['status' => 'ok'], 'cache' => ['status' => 'ok'], 'sms' => ['status' => 'ok'], 'status' => $status, 'generated_at' => '2026-12-03T14:00:00+00:00'];
        foreach ($failing as $sonde => $niveau) {
            $snapshot[$sonde] = ['status' => $niveau];
        }
        Cache::put(HealthcheckService::SNAPSHOT_KEY, $snapshot, 600);
    }

    private function kyc(CarbonInterface $deposeLe): void
    {
        KycDossier::query()->create([
            'subject_type' => Agency::class,
            'subject_id' => Agency::factory()->create()->id,
            'status' => KycDossierStatus::Submitted,
            'submitted_at' => $deposeLe,
        ]);
    }

    private function propositions(int $n): void
    {
        Tag::factory()->count($n)->create(['type' => 'amenity', 'status' => ReferentialStatus::Pending]);
    }

    /** Peu importe le compte : chaque file a son geste, mesuré ou non selon le niveau. */
    private function toutesLesFilesNonVides(): void
    {
        $this->kyc(now()->subDay());
        DB::table('failed_jobs')->insert(['uuid' => 'u-1', 'connection' => 'redis', 'queue' => 'default', 'payload' => '{}', 'exception' => 'x', 'failed_at' => now()]);
    }
}
