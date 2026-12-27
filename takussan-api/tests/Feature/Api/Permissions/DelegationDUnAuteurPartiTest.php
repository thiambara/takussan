<?php

namespace Tests\Feature\Api\Permissions;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\Permissions\ProcessRoleDelegationsJob;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\Capability;
use App\Models\Enums\RoleDelegationStatus;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Permissions\RoleDelegationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;

/**
 * P275.03 (TCK-3337 ; ADR-0035, amendement du 2026-12-23) — une délégation ne survit pas au retrait de
 * son auteur, et reste sans effet, montrée comme telle, pendant sa suspension.
 */
class DelegationDUnAuteurPartiTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $auteur;

    private User $collegue;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Notification::fake();

        $this->agency = Agency::factory()->create(['kind' => AgencyKind::Standard, 'primary_admin_id' => null]);
        $this->auteur = $this->membre('agency_admin');
        $this->collegue = $this->membre('agency_admin');
        $this->agent = $this->membre('agent');
    }

    private function membre(string $role): User
    {
        $user = User::factory()->create($role === 'agency_admin'
            ? ['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET]
            : []);
        $this->materializeRoleProfile($user, $role, $this->agency);

        return $user;
    }

    /** @param array<string, mixed> $attributs */
    private function delegation(string $etat, array $attributs = []): RoleDelegation
    {
        $factory = RoleDelegation::factory();

        return ($etat === 'programmée' ? $factory->scheduled() : $factory)->create([
            'agency_id' => $this->agency->id,
            'user_id' => $this->agent->id,
            'delegator_id' => $this->auteur->id,
            'role' => 'agency_admin',
            ...$attributs,
        ]);
    }

    private function retirer(User $membre): void
    {
        $this->actingAsApi($this->collegue)
            ->deleteJson("/api/agencies/{$this->agency->id}/members/{$membre->id}")
            ->assertSuccessful();
    }

    private function geste(string $geste): void
    {
        $this->actingAsApi($this->collegue)
            ->postJson("/api/agencies/{$this->agency->id}/team/{$this->auteur->id}/{$geste}")
            ->assertSuccessful();
    }

    /** @return list<string> */
    private function avis(User $user): array
    {
        return AppNotification::query()->where('user_id', $user->id)
            ->where('code', 'like', 'role_delegation.%')->orderBy('id')->pluck('code')->all();
    }

    private function sansEffet(RoleDelegation $delegation): ?bool
    {
        $ligne = collect($this->actingAsApi($this->collegue)
            ->getJson("/api/agencies/{$this->agency->id}/role-delegations")
            ->assertOk()->json('data'))->firstWhere('id', $delegation->id);

        return $ligne['author_suspended'];
    }

    private function agitEnAdmin(): bool
    {
        return app(MembershipCapabilityResolver::class)->allows($this->agent->fresh(), Capability::TeamInvite, $this->agency);
    }

    /** @return array<string, array{string}> */
    public static function etats(): array
    {
        return ['active' => ['active'], 'programmée' => ['programmée']];
    }

    #[DataProvider('etats')]
    public function test_le_retrait_de_l_auteur_revoque_la_delegation(string $etat): void
    {
        $delegation = $this->delegation($etat);
        $ailleurs = RoleDelegation::factory()->create(['delegator_id' => $this->auteur->id, 'user_id' => $this->agent->id]);
        $duCollegue = $this->delegation($etat, ['delegator_id' => $this->collegue->id]);

        $this->retirer($this->auteur);

        $this->assertSame(RoleDelegationStatus::Revoked, $delegation->fresh()->status);
        $this->assertSame($this->collegue->id, (int) $delegation->fresh()->revoked_by);
        $this->assertSame(RoleDelegationStatus::Active, $ailleurs->fresh()->status, 'une autre agence n’est pas touchée');
        $this->assertNotSame(RoleDelegationStatus::Revoked, $duCollegue->fresh()->status);
        $this->assertSame([NotificationCode::RoleDelegationRevoked->value], $this->avis($this->agent));
        $this->assertSame([], $this->avis($this->auteur), 'l’ancien membre n’est pas averti');
    }

    public function test_l_absence_declaree_reste_et_sa_delegation_liee_est_revoquee(): void
    {
        $absence = $this->delegation('active', [
            'role' => RoleDelegation::ABSENCE_ROLE,
            'replaces_user_id' => $this->collegue->id,
        ]);
        $liee = $this->delegation('active', ['role' => 'agent', 'covers_absence_id' => $absence->id]);

        $this->retirer($this->auteur);

        $this->assertSame(RoleDelegationStatus::Active, $absence->fresh()->status);
        $this->assertSame(RoleDelegationStatus::Revoked, $liee->fresh()->status);
    }

    public function test_la_suspension_montre_la_delegation_sans_effet_et_la_reactivation_la_rend(): void
    {
        $delegation = $this->delegation('active');
        $this->assertFalse($this->sansEffet($delegation));
        $this->assertTrue($this->agitEnAdmin());

        $this->geste('suspend');
        $this->assertSame(RoleDelegationStatus::Active, $delegation->fresh()->status);
        $this->assertTrue($this->sansEffet($delegation));
        $this->assertFalse($this->agitEnAdmin());

        $this->geste('reactivate');
        $this->assertFalse($this->sansEffet($delegation));
        $this->assertTrue($this->agitEnAdmin());
    }

    public function test_l_activation_ne_s_annonce_pas_tant_que_l_auteur_est_suspendu(): void
    {
        $delegation = $this->delegation('programmée');
        $this->geste('suspend');
        $this->assertTrue($this->sansEffet($delegation));

        $this->travelTo(now()->addDays(2));
        app(ProcessRoleDelegationsJob::class)->handle(app(RoleDelegationService::class));

        $this->assertSame(RoleDelegationStatus::Active, $delegation->fresh()->status);
        $this->assertSame([], $this->avis($this->agent));
        $this->assertSame([], $this->avis($this->auteur));

        $this->geste('reactivate');
        $this->assertFalse($this->sansEffet($delegation));
        $this->assertTrue($this->agitEnAdmin());
    }

    public function test_l_activation_d_un_auteur_actif_ou_reactive_s_annonce(): void
    {
        $this->delegation('programmée');
        $this->geste('suspend');
        $this->geste('reactivate');

        $this->travelTo(now()->addDays(2));
        app(ProcessRoleDelegationsJob::class)->handle(app(RoleDelegationService::class));

        $this->assertSame([NotificationCode::RoleDelegationActivated->value], $this->avis($this->agent));
        $this->assertSame([NotificationCode::RoleDelegationActivatedDelegator->value], $this->avis($this->auteur));
    }

    public function test_l_etat_de_l_auteur_ne_coute_aucune_requete_par_ligne(): void
    {
        $compter = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->actingAsApi($this->collegue)->getJson("/api/agencies/{$this->agency->id}/role-delegations")->assertOk();

            return count(DB::getQueryLog());
        };
        $this->delegation('active');
        $compter();
        $une = $compter();
        foreach (range(1, 4) as $_) {
            $this->delegation('active', ['delegator_id' => $this->membre('agency_admin')->id]);
        }

        $this->assertSame($une, $compter());
    }
}
