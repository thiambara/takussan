<?php

namespace Tests\Feature\Admin\Platform;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\Lease;
use App\Models\PrivacyRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Services\Admin\ImpersonationService;
use App\Services\Privacy\PersonalDataAccessLogger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3081 — les personnes de la console : la liste qui dit qui est qui (verrou, vérifications, recherche par bail,
 * « récemment consultées »), et la fiche de dépannage (profil d'admin, rattachements, consultation possible ou non,
 * activité séparée). La non-fuite vers `support` est éprouvée par ablation (rapport du ticket).
 */
class PersonnesDeLaConsoleTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    /** AC1 — `who` : locataire nommée par son agence, opérateur et son niveau, client sans rattachement. */
    public function test_who_dit_qui_est_qui(): void
    {
        $agence = Agency::factory()->create(['name' => 'Dakar Immo']);
        $locataire = $this->locataire($agence, 'B-2024-031');
        $support = $this->operateur(PlatformProfileLevel::Support);
        $client = User::factory()->create();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $lignes = collect($this->getJson('/api/admin/users?per_page=100')->assertOk()->json('data'))->keyBy('id');

        $this->assertSame([['kind' => 'tenant', 'agency' => ['id' => $agence->id, 'name' => 'Dakar Immo'], 'level' => null]], $lignes[$locataire->id]['who']);
        $this->assertSame([['kind' => 'operator', 'agency' => null, 'level' => 'support']], $lignes[$support->id]['who']);
        $this->assertSame([['kind' => 'customer', 'agency' => null, 'level' => null]], $lignes[$client->id]['who']);
        $this->assertArrayHasKey('locked_until', $lignes[$client->id]);
        $this->assertArrayHasKey('phone_verified_at', $lignes[$client->id]);
    }

    /** AC1 — une page de 20 lignes coûte autant de requêtes qu'une page de 2. */
    public function test_le_cout_d_une_page_ne_depend_pas_du_nombre_de_lignes(): void
    {
        $agence = Agency::factory()->create();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->locataire($agence, 'R-1');

        $petite = $this->requetes('/api/admin/users?per_page=100');
        for ($i = 0; $i < 18; $i++) {
            $i % 2 === 0 ? $this->locataire($agence, 'R-X'.$i) : $this->operateur(PlatformProfileLevel::Viewer);
        }
        $grande = $this->requetes('/api/admin/users?per_page=100');

        $this->assertSame($petite, $grande);
    }

    /** AC2 — la recherche trouve une référence de bail ; `state=locked` ne rend que le verrou qui court. */
    public function test_recherche_par_bail_et_etat_verrouille(): void
    {
        $locataire = $this->locataire(Agency::factory()->create(), 'B-2024-031');
        $verrouille = User::factory()->create(['metadata' => ['locked_at' => now()->subMinutes(2)->toIso8601String()]]);
        $echu = User::factory()->create(['metadata' => ['locked_at' => now()->subHour()->toIso8601String()]]);
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->assertSame([$locataire->id], $this->ids('/api/admin/users?filter[search]=b-2024-031'));

        $reponse = $this->getJson('/api/admin/users?filter[state]=locked')->assertOk();
        $this->assertSame([$verrouille->id], array_column($reponse->json('data'), 'id'));
        $this->assertNotContains($echu->id, array_column($reponse->json('data'), 'id'));
        $reponse->assertJsonPath('meta.counts.locked', 1);
        $this->assertGreaterThanOrEqual(3, $reponse->json('meta.counts.no_2fa'));
    }

    /** « Récemment consultées » : les fiches ouvertes par l'appelant, la plus récente d'abord, sans tracer de lecture. */
    public function test_recemment_consultees_par_moi(): void
    {
        $a = User::factory()->create();
        $b = User::factory()->create();
        User::factory()->create();
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->getJson("/api/admin/users/{$a->id}")->assertOk();
        $this->travel(1)->minutes();
        $this->getJson("/api/admin/users/{$b->id}")->assertOk();
        $traces = Activity::query()->where('log_name', PersonalDataAccessLogger::LOG_NAME)->count();

        $reponse = $this->getJson('/api/admin/users?filter[viewed_by_me]=1')->assertOk();

        $this->assertSame([$b->id, $a->id], array_column($reponse->json('data'), 'id'));
        $this->assertSame(User::query()->count(), $reponse->json('meta.total_users'));
        $this->assertSame($traces, Activity::query()->where('log_name', PersonalDataAccessLogger::LOG_NAME)->count());
    }

    /** AC3 — fiche d'un admin d'agence : son agence est nommée, dans ses profils et dans ses rôles. */
    public function test_la_fiche_d_un_admin_d_agence_nomme_son_agence(): void
    {
        $agence = Agency::factory()->create(['name' => 'Dakar Immo']);
        $admin = User::factory()->create();
        AgencyAdminProfile::query()->create(['user_id' => $admin->id, 'agency_id' => $agence->id, 'status' => 'active']);
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $fiche = $this->getJson("/api/admin/users/{$admin->id}")->assertOk();

        $fiche->assertJsonPath('data.profiles.agency_admin.0.agency_name', 'Dakar Immo');
        $this->assertSame('Dakar Immo', collect($fiche->json('data.roles'))->firstWhere('name', 'agency_admin')['agency_name']);
    }

    /** AC3 — `can_impersonate` par les gardes mêmes de `start` (test croisé), et absent pour `support`. */
    public function test_consultation_possible_ou_non_par_les_gardes_de_start(): void
    {
        Notification::fake();
        $operateur = $this->operateur(PlatformProfileLevel::Support);
        $bloque = User::factory()->create(['status' => UserStatus::Blocked]);
        $locataire = $this->locataire(Agency::factory()->create(), 'C-1');
        $moi = $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        foreach ([[$operateur, 'target_operator'], [$moi, 'target_self'], [$bloque, 'target_inactive'], [$locataire, null]] as [$cible, $refus]) {
            $this->getJson("/api/admin/users/{$cible->id}")->assertOk()
                ->assertJsonPath('data.can_impersonate', $refus === null)
                ->assertJsonPath('data.impersonation_refusal', $refus);

            try {
                app(ImpersonationService::class)->start($moi, $cible, 'Ticket 4833, vérifier son tableau de bord.');
                $this->assertNull($refus, 'start a laissé passer ce que la fiche refuse.');
            } catch (ApiError $e) {
                $this->assertSame('impersonation.'.$refus, $e->errorCode);
            }
        }
    }

    /** AC3 — NON-FUITE : `support` ne reçoit ni la consultation possible, ni le registre, ni les exports, ni l'effacement. */
    public function test_support_ne_recoit_ni_le_registre_ni_la_consultation(): void
    {
        $cible = $this->locataire(Agency::factory()->create(), 'D-1');
        PrivacyRequest::query()->create([
            'user_id' => $cible->id, 'type' => 'access', 'channel' => 'email', 'received_at' => now(),
            'requester_name' => 'X', 'requester_contact' => 'x@example.test',
        ]);
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $data = $this->getJson("/api/admin/users/{$cible->id}")->assertOk()->json('data');

        foreach (['can_impersonate', 'impersonation_refusal'] as $cle) {
            $this->assertArrayNotHasKey($cle, $data);
        }
        foreach (['privacy_requests', 'data_exports', 'erasure'] as $cle) {
            $this->assertArrayNotHasKey($cle, $data['attachments']);
        }
        $this->assertSame('D-1', $data['attachments']['leases'][0]['reference_number']);

        $this->app['auth']->forgetGuards();
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $data = $this->getJson("/api/admin/users/{$cible->id}")->assertOk()->json('data');
        $this->assertCount(1, $data['attachments']['privacy_requests']);
        $this->assertArrayHasKey('can_impersonate', $data);
    }

    /** AC4 — `side=team` rend l'opérateur et son motif ; `side=self` ne contient aucune consultation d'opérateur. */
    public function test_l_activite_separe_la_personne_et_l_equipe(): void
    {
        $cible = User::factory()->create(['metadata' => ['locked_at' => now()->subMinute()->toIso8601String()]]);
        activity('User')->causedBy($cible)->performedOn($cible)->event('profile_updated')->log('profile_updated');
        $pape = $this->operateur(PlatformProfileLevel::Support, ['first_name' => 'Pape', 'last_name' => 'Ndiaye']);
        $this->actingAsWithStepUp($pape);
        $this->getJson("/api/admin/users/{$cible->id}")->assertOk();
        $this->postJson("/api/admin/users/{$cible->id}/unlock", ['reason' => 'ticket 4833'])->assertOk();

        $equipe = $this->getJson("/api/admin/users/{$cible->id}/activity?filter[side]=team")->assertOk()->json('data');
        $deblocage = collect($equipe)->firstWhere('event', 'super_admin_account_unlocked');
        $this->assertSame('Pape Ndiaye', $deblocage['causer']['name']);
        $this->assertSame('ticket 4833', $deblocage['properties']['reason']);
        $this->assertContains(PersonalDataAccessLogger::EVENT, array_column($equipe, 'event'));
        $this->assertNotContains('profile_updated', array_column($equipe, 'event'));

        $soi = $this->getJson("/api/admin/users/{$cible->id}/activity?filter[side]=self")->assertOk()->json('data');
        $this->assertSame(['profile_updated'], array_column($soi, 'event'));

        // Sans `side` : les deux mêlés, à l'ancienne forme.
        $tout = $this->getJson("/api/admin/users/{$cible->id}/activity")->assertOk()->json('data');
        $this->assertContains('profile_updated', array_column($tout, 'event'));
        $this->assertArrayHasKey('causer_id', $tout[0]);
    }

    private function locataire(Agency $agence, string $reference): User
    {
        $user = User::factory()->create();
        $client = Customer::factory()->create(['user_id' => $user->id, 'agency_id' => $agence->id]);
        Lease::factory()->create([
            'tenant_id' => $client->id, 'agency_id' => $agence->id,
            'reference_number' => $reference, 'status' => LeaseStatus::Active,
        ]);

        return $user;
    }

    /** @return list<int> */
    private function ids(string $url): array
    {
        return array_column($this->getJson($url)->assertOk()->json('data'), 'id');
    }

    private function requetes(string $url): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson($url)->assertOk();
        $n = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $n;
    }
}
