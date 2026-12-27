<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\MaintenanceWindow;
use App\Models\User;
use App\Services\Auth\OAuthSessionOpener;
use App\Services\Auth\SessionTokenIssuer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Cache;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\FakeSmsRouter;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

class MaintenanceModeTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    public function test_down_mode_blocks_non_admin_api_but_not_admin_namespace(): void
    {
        $this->window('down', now()->subMinute(), now()->addHour());

        $this->actingAsRole('agency_admin');
        $this->getJson('/api/properties')->assertStatus(503);

        $this->actingAsRole('super_admin');
        $this->getJson('/api/admin/maintenance')->assertOk();
    }

    public function test_read_only_blocks_mutations_but_allows_reads(): void
    {
        $this->window('read_only', now()->subMinute(), now()->addHour());
        $this->actingAsRole('agency_admin');

        $this->postJson('/api/properties', [])->assertStatus(503);
        $this->getJson('/api/properties')->assertOk();
    }

    /**
     * P98.09 (TCK-1174) — la connexion et `GET /api/auth/me` échappent à la fenêtre, dans les deux
     * modes : l'opérateur qui doit la lever se connecte, et la console, qui lit `/auth/me` avant de
     * se rendre, se charge. Avant, `down` rendait 503 aux deux, `read_only` à la connexion.
     */
    public function test_a_super_admin_signs_in_and_loads_the_console_during_a_window(): void
    {
        foreach (['down', 'read_only'] as $mode) {
            MaintenanceWindow::query()->delete();
            Cache::flush();
            $this->window($mode, now()->subMinute(), now()->addHour());

            $operator = $this->actingAsRole('super_admin', ['password' => bcrypt('motdepasse-98-09')]);
            $this->app['auth']->forgetGuards();

            // La connexion passe la fenêtre : 200, le jeton ou la demande du second facteur du compte.
            $login = $this->postJson('/api/auth/login', ['email' => $operator->email, 'password' => 'motdepasse-98-09'])
                ->assertOk();
            $this->assertTrue($login->json('token') !== null || $login->json('requires_2fa') === true, $mode);

            $token = $operator->createToken('p98-09')->plainTextToken;
            $this->app['auth']->forgetGuards();
            $this->withToken($token)->getJson('/api/auth/me')->assertOk();
            if ($mode === 'down') {
                $this->withToken($token)->getJson('/api/properties')->assertStatus(503);
            }
        }
    }

    /**
     * P276.01 (TCK-3312) — lever la fenêtre exige un second facteur récent (TCK-3070), et la confirmation qui a servi à
     * l'ouvrir est périmée au bout de 10 minutes : le step-up passe la fenêtre, dans les deux modes. Le reste de la
     * famille 2FA, non.
     */
    #[TestWith(['read_only'])]
    #[TestWith(['down'])]
    public function test_l_operateur_reconfirme_son_second_facteur_puis_leve_la_fenetre(string $mode): void
    {
        $operator = $this->operateur(PlatformProfileLevel::SuperAdmin);
        $token = app(SessionTokenIssuer::class)->issue($operator, 'console')['token'];
        $operator->tokens()->latest('id')->firstOrFail()->forceFill(['two_factor_verified_at' => now()->subMinutes(20)])->save();
        $window = $this->window($mode, now()->subMinute(), now()->addHour());

        $this->withToken($token)->deleteJson('/api/admin/maintenance')
            ->assertForbidden()->assertJsonPath('code', 'two_factor_step_up_required');

        foreach (['enable', 'confirm', 'disable', 'recovery-codes/regenerate'] as $voisin) {
            $this->withToken($token)->postJson("/api/auth/two-factor/{$voisin}")
                ->assertStatus(503)->assertJsonPath('code', 'maintenance.in_progress');
        }

        $this->withToken($token)->postJson('/api/auth/two-factor/step-up', [
            'code' => (new Google2FA)->getCurrentOtp(self::TEST_TWO_FACTOR_SECRET),
        ])->assertOk();

        $this->withToken($token)->deleteJson('/api/admin/maintenance')->assertOk();
        $this->assertNotNull($window->fresh()->cancelled_at);
    }

    /**
     * P294.07 (TCK-3498) — retirer un accès passe la fenêtre, dans les deux modes : se déconnecter, fermer la session
     * d'un appareil perdu. Le reste de la famille attend la fin.
     */
    #[TestWith(['read_only'])]
    #[TestWith(['down'])]
    public function test_se_deconnecter_et_fermer_une_session_passent_la_fenetre(string $mode): void
    {
        $user = $this->actingAsRole('customer');
        $this->app['auth']->forgetGuards();
        $jeton = $user->createToken('courant')->plainTextToken;
        $perdu = $user->createToken('appareil perdu');
        $window = $this->window($mode, now()->subMinute(), now()->addHour());

        $idPerdu = $perdu->accessToken->id;
        foreach ([
            ['DELETE', '/api/auth/me/deletion-request'],
            ['DELETE', '/api/auth/secondary-phone'], ['PUT', '/api/auth/profile'], ['POST', '/api/auth/two-factor/disable'],
            ['POST', '/api/auth/forgot-password'],
        ] as [$methode, $adresse]) {
            $this->withToken($jeton)->json($methode, $adresse)->assertStatus(503)->assertJsonPath('code', 'maintenance.in_progress');
        }
        $this->withToken($jeton)->getJson('/api/auth/sessions')->assertStatus($mode === 'down' ? 503 : 200);

        $this->withToken($jeton)->deleteJson("/api/auth/sessions/{$idPerdu}")->assertNoContent();
        $this->withToken($jeton)->postJson('/api/auth/logout')->assertOk();

        $window->delete();
        foreach ([$jeton, $perdu->plainTextToken] as $retire) {
            $this->app['auth']->forgetGuards();
            $this->withToken($retire)->getJson('/api/auth/me')->assertUnauthorized();
        }
    }

    private const CONNU = '+221771234501';

    private const INCONNU = '+221771234502';

    /**
     * P294.08 (TCK-3526, ADR-0147, point 5) — en lecture seule, un compte existant entre par téléphone pour consulter. Un
     * numéro sans compte reçoit les mêmes réponses jusqu'au code juste ; il n'ouvre alors aucun compte.
     */
    public function test_en_lecture_seule_un_compte_existant_entre_par_telephone_et_aucun_ne_se_cree(): void
    {
        config(['auth.phone_login.enabled' => true]);
        $sms = FakeSmsRouter::install();
        $compte = User::factory()->create(['phone' => self::CONNU, 'phone_verified_at' => now()]);
        $window = $this->window('read_only', now()->subMinute(), now()->addMinutes(3));
        $comptes = User::query()->count();

        $demandes = [];
        $codesFaux = [];
        foreach ([self::CONNU, self::INCONNU] as $numero) {
            $demande = $this->postJson('/api/auth/phone/request-code', ['phone' => $numero])->assertStatus(202);
            $demandes[] = Arr::except($demande->json(), ['otp_preview']);
            $faux = $sms->lastCodeFor($numero) === '000000' ? '111111' : '000000';
            $codesFaux[] = $this->postJson('/api/auth/phone/verify-code', ['phone' => $numero, 'code' => $faux])->assertStatus(422)->json();
        }
        $this->assertSame($demandes[0], $demandes[1]);
        $this->assertSame($codesFaux[0], $codesFaux[1]);

        $this->postJson('/api/auth/phone/verify-code', ['phone' => self::CONNU, 'code' => $sms->lastCodeFor(self::CONNU)])
            ->assertOk()->assertJsonPath('user.id', $compte->id)->assertJsonPath('is_new_account', false);

        $code = ['phone' => self::INCONNU, 'code' => $sms->lastCodeFor(self::INCONNU)];
        $this->postJson('/api/auth/phone/verify-code', $code)->assertStatus(503)
            ->assertJsonPath('code', 'maintenance.in_progress')
            ->assertJsonPath('maintenance.window.id', $window->id);
        $this->assertSame($comptes, User::query()->count());

        // Le code refusé n'est pas brûlé : la fenêtre finie, il ouvre le compte.
        $this->travel(4)->minutes();
        $this->postJson('/api/auth/phone/verify-code', $code)->assertOk()->assertJsonPath('is_new_account', true);
    }

    /** P294.08 — le second facteur d'un compte social, dont le rappel (`GET`) passe déjà. */
    public function test_en_lecture_seule_le_second_facteur_d_un_compte_social_ouvre_la_session(): void
    {
        $compte = User::factory()->create(['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET]);
        $defi = app(OAuthSessionOpener::class)->open($compte, 'google', request())->getData(true)['data']['challenge'];
        $this->window('read_only', now()->subMinute(), now()->addHour());

        $this->postJson('/api/auth/oauth/2fa', ['challenge' => $defi, 'two_factor_code' => (new Google2FA)->getCurrentOtp(self::TEST_TWO_FACTOR_SECRET)])
            ->assertOk()->assertJsonPath('data.user.id', $compte->id);
    }

    /** P294.08 — ces routes, une à une, et pas leurs voisines : ouvertes en lecture seule, fermées en arrêt complet. */
    #[TestWith(['auth/phone/request-code', 422])]
    #[TestWith(['auth/phone/verify-code', 422])]
    #[TestWith(['auth/oauth/2fa', 422])]
    #[TestWith(['share/jeton-inconnu', 404])]
    #[TestWith(['broadcasting/auth', 401])]
    #[TestWith(['share/jeton-inconnu/download', null], 'un téléchargement se compte')]
    #[TestWith(['auth/register', null])]
    #[TestWith(['auth/forgot-password', null])]
    #[TestWith(['auth/phone/verify-otp', null])]
    #[TestWith(['auth/phone/send-otp', null])]
    #[TestWith(['auth/two-factor/confirm', null])]
    public function test_les_routes_ouvertes_en_lecture_seule_se_nomment_une_a_une(string $route, ?int $statut): void
    {
        config(['auth.phone_login.enabled' => true]);

        $window = $this->window('read_only', now()->subMinute(), now()->addHour());
        $lecture = $this->postJson("/api/{$route}")->assertStatus($statut ?? 503);
        if ($statut === null) {
            $lecture->assertJsonPath('code', 'maintenance.in_progress');
        }

        $window->update(['mode' => 'down']);
        $this->postJson("/api/{$route}")->assertStatus(503)->assertJsonPath('code', 'maintenance.in_progress');
    }

    public function test_public_status_shows_banner_30_minutes_before_window(): void
    {
        $this->window('banner', now()->addMinutes(20), now()->addHour());

        $this->getJson('/api/maintenance/status')
            ->assertOk()
            ->assertHeader('Cache-Control', 'max-age=60, public')
            ->assertJsonPath('data.active', false)
            ->assertJsonPath('data.show_banner', true)
            ->assertJsonPath('data.window.mode', 'banner');
    }

    /**
     * P294.10 (TCK-3458) — le cache de 60 secondes garde la fenêtre, jamais le verdict : lu avant un changement puis
     * après, sans vider le cache, le statut est juste à l'instant où il est lu.
     */
    public function test_le_statut_garde_en_cache_suit_l_heure(): void
    {
        $this->travelTo('2026-12-24 12:00:00');
        $this->window('down', '2026-12-24 12:30:20', '2026-12-24 12:30:40');

        $this->statutDansLaMemeCopie('2026-12-24 12:00:10', active: false, bandeau: false);
        $this->travelTo('2026-12-24 12:00:20');
        $this->assertStatut(active: false, bandeau: true);

        $this->statutDansLaMemeCopie('2026-12-24 12:30:10', active: false, bandeau: true);
        $this->travelTo('2026-12-24 12:30:20');
        $this->assertStatut(active: true, bandeau: true);

        $this->travelTo('2026-12-24 12:30:40');
        $this->assertStatut(active: false, bandeau: false)->assertJsonPath('data.window', null);
    }

    /** P294.10 (TCK-3458) — 60 secondes au plus, et jamais au-delà du prochain changement du statut. */
    #[TestWith(['2026-12-24 12:00:10', 10], 'dix secondes avant le bandeau')]
    #[TestWith(['2026-12-24 12:10:00', 60], 'loin de tout changement')]
    #[TestWith(['2026-12-24 12:30:10', 10], 'dix secondes avant le début')]
    #[TestWith(['2026-12-24 12:59:50', 10], 'dix secondes avant la fin')]
    #[TestWith(['2026-12-24 13:00:00', 60], 'fenêtre finie')]
    public function test_la_duree_de_la_copie_s_arrete_au_prochain_changement(string $instant, int $duree): void
    {
        $this->window('read_only', '2026-12-24 12:30:20', '2026-12-24 13:00:00');
        $this->travelTo($instant);

        $this->getJson('/api/maintenance/status')->assertOk()
            ->assertHeader('Cache-Control', "max-age={$duree}, public");
    }

    /** Vide le cache, puis lit à `$instant` : les lectures des 60 secondes suivantes viennent de cette copie. */
    private function statutDansLaMemeCopie(string $instant, bool $active, bool $bandeau): void
    {
        Cache::flush();
        $this->travelTo($instant);
        $this->assertStatut($active, $bandeau);
    }

    private function assertStatut(bool $active, bool $bandeau): TestResponse
    {
        return $this->getJson('/api/maintenance/status')->assertOk()
            ->assertJsonPath('data.active', $active)
            ->assertJsonPath('data.show_banner', $bandeau);
    }

    public function test_schedule_validates_dates(): void
    {
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/maintenance', [
            'starts_at' => now()->subMinute()->toISOString(),
            'ends_at' => now()->addHour()->toISOString(),
            'mode' => 'banner',
            'severity' => 'scheduled',
            'messages' => ['fr' => 'Maintenance planifiée'],
        ])->assertUnprocessable();
    }

    public function test_schedule_and_cancel_are_audited(): void
    {
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/maintenance', [
            'starts_at' => now()->addMinutes(10)->toISOString(),
            'ends_at' => now()->addHour()->toISOString(),
            'mode' => 'banner',
            'severity' => 'scheduled',
            'messages' => ['fr' => 'Maintenance planifiée', 'en' => 'Scheduled maintenance'],
        ])->assertCreated()
            ->assertJsonPath('data.window.mode', 'banner');

        $this->deleteJson('/api/admin/maintenance')
            ->assertOk()
            ->assertJsonPath('data.window', null);

        $this->assertTrue(Activity::query()->where('event', 'super_admin_maintenance_scheduled')->exists());
        $this->assertTrue(Activity::query()->where('event', 'super_admin_maintenance_cancelled')->exists());
    }

    private function window(string $mode, mixed $startsAt, mixed $endsAt): MaintenanceWindow
    {
        return MaintenanceWindow::create([
            'starts_at' => $startsAt,
            'ends_at' => $endsAt,
            'mode' => $mode,
            'severity' => $mode === 'down' ? 'interruption' : 'scheduled',
            'messages' => ['fr' => 'Maintenance planifiée', 'en' => 'Scheduled maintenance', 'wo' => 'Maintenance'],
            'banner_lead_minutes' => 30,
        ]);
    }

    /** TCK-2743 (lot 3) — une fenêtre de maintenance programmée avec décalage : les instants désignés. */
    public function test_debut_et_fin_recus_avec_decalage_sont_les_instants_designes(): void
    {
        $this->travelTo('2026-11-12 10:00:00');
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/maintenance', [
            'starts_at' => '2026-11-12T12:00:00+01:00',
            'ends_at' => '2026-11-12T14:30:00+01:00',
            'mode' => 'banner',
            'severity' => 'scheduled',
            'messages' => ['fr' => 'Maintenance planifiée', 'en' => 'Scheduled maintenance'],
        ])->assertCreated();

        $fenetre = MaintenanceWindow::query()->sole();
        $this->assertSame('2026-11-12 11:00:00', $fenetre->getRawOriginal('starts_at'));
        $this->assertSame('2026-11-12 13:30:00', $fenetre->getRawOriginal('ends_at'));
    }
}
