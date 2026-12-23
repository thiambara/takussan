<?php

namespace Tests\Feature\Middleware;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * Probes the resolution order on a synthetic route that echoes the team_id
 * Spatie sees once the middleware finishes — that's the contract that
 * matters for downstream authorization.
 */
class ResolveActiveProfileTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const PROBE_ROUTE = '/api/__test/active-profile-probe';

    protected function setUp(): void
    {
        parent::setUp();

        Route::prefix('api')
            ->middleware(['api', 'auth:sanctum'])
            ->get('/__test/active-profile-probe', function () {
                $profile = request()->activeProfile();

                return response()->json([
                    // TCK-278 — `team_id` est devenu l'agency_id porté par le
                    // profil actif (la fonction spatie a disparu en P3).
                    'team_id' => $profile?->agency_id,
                    'profile_id' => $profile?->getKey(),
                    'profile_class' => $profile ? $profile::class : null,
                ]);
            });
    }

    public function test_header_x_profile_id_takes_precedence_and_sets_team_id(): void
    {
        $user = User::factory()->create();
        $a = Agency::factory()->create();
        $b = Agency::factory()->create();
        $ownerA = OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $a->id]);
        $agentB = AgentProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $b->id]);

        Sanctum::actingAs($user);

        $this->withHeaders(['X-Profile-Id' => "agent:{$agentB->id}"])
            ->getJson(self::PROBE_ROUTE)
            ->assertOk()
            ->assertJsonPath('team_id', $b->id)
            ->assertJsonPath('profile_id', $agentB->id);

        // Header still wins over a different cookie value.
        $this->withCredentials()->withUnencryptedCookie('active_profile_id', "owner:{$ownerA->id}")
            ->withHeaders(['X-Profile-Id' => "agent:{$agentB->id}"])
            ->getJson(self::PROBE_ROUTE)
            ->assertOk()
            ->assertJsonPath('team_id', $b->id);
    }

    public function test_query_profile_id_is_honored_when_header_absent(): void
    {
        $user = User::factory()->create();
        $a = Agency::factory()->create();
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $a->id]);

        Sanctum::actingAs($user);

        $this->getJson(self::PROBE_ROUTE."?profile_id=owner:{$owner->id}")
            ->assertOk()
            ->assertJsonPath('team_id', $a->id)
            ->assertJsonPath('profile_id', $owner->id);
    }

    public function test_explicit_signal_for_foreign_profile_returns_403(): void
    {
        $me = User::factory()->create();
        $other = User::factory()->create();
        $agency = Agency::factory()->create();
        $foreignOwner = OwnerProfile::factory()->create([
            'user_id' => $other->id,
            'agency_id' => $agency->id,
        ]);

        Sanctum::actingAs($me);

        $this->withHeaders(['X-Profile-Id' => "owner:{$foreignOwner->id}"])
            ->getJson(self::PROBE_ROUTE)
            ->assertStatus(403);
    }

    public function test_cookie_falls_back_when_no_explicit_signal(): void
    {
        $user = User::factory()->create();
        $a = Agency::factory()->create();
        $b = Agency::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $a->id]);
        $agentB = AgentProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $b->id]);

        Sanctum::actingAs($user);

        $this->withCredentials()->withUnencryptedCookie('active_profile_id', "agent:{$agentB->id}")
            ->getJson(self::PROBE_ROUTE)
            ->assertOk()
            ->assertJsonPath('team_id', $b->id)
            ->assertJsonPath('profile_id', $agentB->id);
    }

    public function test_invalid_cookie_is_ignored_silently(): void
    {
        $user = User::factory()->create();
        $a = Agency::factory()->create();
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $a->id]);

        Sanctum::actingAs($user);

        // Stale cookie pointing at a profile that no longer exists for this
        // user — middleware must not abort, just fall back to auto-single.
        $this->withCredentials()->withUnencryptedCookie('active_profile_id', 'owner:99999')
            ->getJson(self::PROBE_ROUTE)
            ->assertOk()
            ->assertJsonPath('team_id', $a->id)
            ->assertJsonPath('profile_id', $owner->id);
    }

    public function test_auto_bascule_when_user_has_exactly_one_profile(): void
    {
        $user = User::factory()->create();
        $agency = Agency::factory()->create();
        $profile = OwnerProfile::factory()->create([
            'user_id' => $user->id,
            'agency_id' => $agency->id,
        ]);

        Sanctum::actingAs($user);

        $this->getJson(self::PROBE_ROUTE)
            ->assertOk()
            ->assertJsonPath('team_id', $agency->id)
            ->assertJsonPath('profile_id', $profile->id);
    }

    public function test_no_profile_does_not_abort_for_admin_users(): void
    {
        $admin = User::factory()->create();

        Sanctum::actingAs($admin);

        $response = $this->getJson(self::PROBE_ROUTE)->assertOk();

        // No profile resolved — the request scope holds no active_profile.
        $this->assertNull($response->json('profile_id'));
        $this->assertNull($response->json('profile_class'));
    }

    public function test_active_profile_hint_header_resolves_like_a_cookie(): void
    {
        $user = User::factory()->create();
        $a = Agency::factory()->create();
        $b = Agency::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $a->id]);
        $agentB = AgentProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $b->id]);

        Sanctum::actingAs($user);

        $this->withHeaders(['X-Active-Profile-Hint' => "agent:{$agentB->id}"])
            ->getJson(self::PROBE_ROUTE)
            ->assertOk()
            ->assertJsonPath('team_id', $b->id)
            ->assertJsonPath('profile_id', $agentB->id);
    }

    public function test_stale_active_profile_hint_is_silently_ignored(): void
    {
        $user = User::factory()->create();
        $a = Agency::factory()->create();
        $owner = OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $a->id]);

        Sanctum::actingAs($user);

        // A stale hint (e.g. a cookie value left over after migrate:fresh
        // --seed) must not abort the request — soft signal, mirrors the
        // cookie semantics. Fallback paths still resolve the active profile.
        $this->withHeaders(['X-Active-Profile-Hint' => 'owner:99999'])
            ->getJson(self::PROBE_ROUTE)
            ->assertOk()
            ->assertJsonPath('team_id', $a->id)
            ->assertJsonPath('profile_id', $owner->id);
    }

    /**
     * TCK-3208 (P262.01 ; ADR-0004, amendement du 2026-12-23) — un agent de A et de B, écarté de A, dont l'écran porte
     * encore l'indice de A.
     *
     * @return array{0: User, 1: Agency, 2: string}
     */
    private function agentEcarteDeA(string $geste): array
    {
        $a = Agency::factory()->create();
        $b = Agency::factory()->create();
        $agent = User::factory()->create();
        $profilA = AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $a->id, 'status' => 'active']);
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $b->id, 'status' => 'active']);

        Sanctum::actingAs($this->agencyAdmin($a));
        match ($geste) {
            'suspendu' => $this->postJson("/api/agencies/{$a->id}/team/{$agent->id}/suspend")->assertOk(),
            'retiré' => $this->deleteJson("/api/agencies/{$a->id}/members/{$agent->id}")->assertSuccessful(),
        };
        Sanctum::actingAs($agent->fresh());

        return [$agent, $b, "agent:{$profilA->id}"];
    }

    #[TestWith(['suspendu'])]
    #[TestWith(['retiré'])]
    public function test_une_ecriture_sous_un_profil_perdu_est_refusee_et_n_ecrit_rien(string $geste): void
    {
        [, $b, $indice] = $this->agentEcarteDeA($geste);
        $client = ['first_name' => 'Awa', 'last_name' => 'Diop', 'email' => 'awa@example.test', 'phone' => '+221771234567'];
        $bien = ['title' => 'Studio Mermoz', 'type' => 'apartment', 'contract_type' => 'rent', 'rent_period' => 'monthly', 'price' => 150000];

        $sousA = $this->withHeaders(['X-Active-Profile-Hint' => $indice]);
        $sousA->postJson('/api/customers', $client)
            ->assertStatus(409)
            ->assertJsonPath('code', 'profile.no_longer_active')
            ->assertJsonPath('message', __('errors.profile.no_longer_active'));
        $sousA->postJson('/api/properties', $bien)->assertStatus(409)->assertJsonPath('code', 'profile.no_longer_active');
        $this->assertSame(0, Customer::query()->count());
        $this->assertSame(0, Property::query()->count());

        // Témoin : la même écriture, faite sans l'indice perdu, se range bien dans B.
        $this->withHeaders(['X-Active-Profile-Hint' => ''])->postJson('/api/customers', $client)->assertCreated();
        $this->assertSame($b->id, (int) Customer::query()->sole()->agency_id);
    }

    public function test_un_profil_perdu_reste_muet_en_lecture_et_sur_les_routes_du_compte(): void
    {
        [, $b, $indice] = $this->agentEcarteDeA('suspendu');
        $bien = Property::factory()->create(['agency_id' => $b->id, 'visibility' => 'public', 'status' => 'available']);
        $sousA = $this->withHeaders(['X-Active-Profile-Hint' => $indice]);

        $sousA->getJson(self::PROBE_ROUTE)->assertOk()->assertJsonPath('team_id', $b->id);
        $neRefusePas = fn (TestResponse $reponse) => $this->assertStringNotContainsString('profile.no_longer_active', (string) $reponse->getContent());
        $neRefusePas($sousA->patchJson('/api/me/active-profile', ['profile_id' => 'agent:0']));
        $neRefusePas($sousA->postJson("/api/public/properties/{$bien->slug}/contact-message", []));
        $neRefusePas($sousA->postJson("/api/public/properties/{$bien->slug}/contact-lead", []));
        $neRefusePas($sousA->postJson('/api/broadcasting/auth', []));
        // Publiques sans être sous `api/public` : accepter une invitation, ouvrir un partage.
        $neRefusePas($sousA->postJson('/api/invitations/jeton-inconnu/accept', []));
        $neRefusePas($sousA->postJson('/api/share/jeton-inconnu', []));
        // Les parcours d'accueil ouvrent un autre espace, la console ne lit pas le profil actif.
        $neRefusePas($sousA->postJson('/api/host/individual/onboard', []));
        $neRefusePas($sousA->postJson('/api/owner/onboard/complete', []));
        $neRefusePas($sousA->postJson('/api/admin/agencies/0/suspend', []));
        $sousA->postJson('/api/auth/logout')->assertSuccessful();
    }

    /** L'indice d'un compte qui n'a jamais eu ce profil, ou qui ne se lit pas, reste muet pour une écriture aussi. */
    public function test_un_indice_etranger_illisible_ou_jamais_actif_ne_refuse_pas_une_ecriture(): void
    {
        $agent = User::factory()->create();
        $agency = Agency::factory()->create();
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agency->id, 'status' => 'active']);
        $etranger = AgentProfile::factory()->create(['agency_id' => $agency->id, 'status' => 'suspended']);
        $invitation = AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => Agency::factory()->create()->id, 'status' => 'draft']);
        Sanctum::actingAs($agent);

        foreach (["agent:{$etranger->id}", "agent:{$invitation->id}", 'agent:99999999', 'agent:abc', 'inconnu:1', 'illisible'] as $i => $indice) {
            $this->withHeaders(['X-Active-Profile-Hint' => $indice])
                ->postJson('/api/customers', ['first_name' => 'Awa', 'last_name' => "Diop{$i}", 'email' => "awa{$i}@example.test", 'phone' => "+22177123450{$i}"])
                ->assertCreated();
        }
        $this->assertSame(6, Customer::query()->where('agency_id', $agency->id)->count());
    }

    public function test_strict_header_still_beats_active_profile_hint(): void
    {
        $user = User::factory()->create();
        $a = Agency::factory()->create();
        $b = Agency::factory()->create();
        $ownerA = OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $a->id]);
        $agentB = AgentProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $b->id]);

        Sanctum::actingAs($user);

        $this->withHeaders([
            'X-Profile-Id' => "agent:{$agentB->id}",
            'X-Active-Profile-Hint' => "owner:{$ownerA->id}",
        ])
            ->getJson(self::PROBE_ROUTE)
            ->assertOk()
            ->assertJsonPath('team_id', $b->id)
            ->assertJsonPath('profile_id', $agentB->id);
    }

    public function test_multiple_profiles_without_signal_does_not_pick_arbitrarily(): void
    {
        $user = User::factory()->create();
        $a = Agency::factory()->create();
        $b = Agency::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $a->id]);
        OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $b->id]);

        Sanctum::actingAs($user);

        $response = $this->getJson(self::PROBE_ROUTE)->assertOk();

        // Resolver should refuse to guess. Downstream legacy team_id stays
        // whatever was set earlier in the pipeline (here: null).
        $this->assertNull($response->json('profile_id'));
    }
}
