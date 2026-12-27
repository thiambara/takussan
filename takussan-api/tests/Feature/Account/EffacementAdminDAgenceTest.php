<?php

namespace Tests\Feature\Account;

use App\Models\AccountDeletionRequest;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\UserStatus;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use App\Services\Account\ErasedAgencyAdmin;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\FabriqueDemandesEtVisites;

/**
 * TCK-2166 (P204.02) — l'effacement du seul administrateur, ou de l'administrateur principal,
 * d'une agence (décision du porteur du 2026-10-24) :
 *  - espace `individual`, ou agence sans autre personnel actif : l'agence passe `inactive` à l'exécution ;
 *  - un autre administrateur existe : `primary_admin_id` lui passe à l'exécution ;
 *  - du personnel mais aucun autre administrateur : une obligation, que le compte lève en promouvant un membre.
 */
class EffacementAdminDAgenceTest extends ApiTestCase
{
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    private function agenceDe(?User &$admin = null, AgencyKind $kind = AgencyKind::Standard): Agency
    {
        $agence = Agency::factory()->create(['kind' => $kind, 'status' => AgencyStatus::Active]);
        $admin = $this->personnel($agence, 'agency_admin');
        $agence->forceFill(['primary_admin_id' => $admin->id])->save();

        return $agence;
    }

    private function effacer(User $user): void
    {
        app(AccountDeletionService::class)->requestDeletion($user);
        $this->executer($user);
    }

    private function executer(User $user): void
    {
        $request = AccountDeletionRequest::query()->where('user_id', $user->id)->sole();
        $request->forceFill(['scheduled_for' => now()->subMinute()])->save();
        app(AccountDeletionService::class)->executeDeletion($request->fresh());
    }

    private function obligationsDAgence(User $user): array
    {
        return array_values(array_filter(
            app(AccountDeletionService::class)->collectOpenObligations($user),
            fn (array $o) => $o['type'] === 'agency_admin_succession',
        ));
    }

    public function test_l_espace_individuel_passe_inactif_a_l_execution(): void
    {
        $agence = $this->agenceDe($admin, AgencyKind::Individual);
        $this->bailleur($agence);

        $this->assertSame([], $this->obligationsDAgence($admin));
        $this->effacer($admin);

        $this->assertSame(AgencyStatus::Inactive, $agence->fresh()->status);
    }

    public function test_une_agence_sans_autre_membre_actif_passe_inactive(): void
    {
        $agence = $this->agenceDe($admin);

        $this->effacer($admin);

        $this->assertSame(AgencyStatus::Inactive, $agence->fresh()->status);
    }

    /** P313.06 (TCK-3661, ADR-0048, amendement du 2026-10-24, points 1 et 3) — promouvoir un bailleur ne s'impose pas. */
    public function test_une_agence_qui_n_a_plus_que_des_bailleurs_passe_inactive_sans_obligation(): void
    {
        $agence = $this->agenceDe($admin);
        $this->bailleur($agence);
        $ancien = $this->personnel($agence);
        $ancien->agentProfiles()->update(['status' => AgentProfileStatus::Suspended->value]);

        $this->assertSame([], $this->obligationsDAgence($admin));
        $this->effacer($admin);

        $this->assertSame(AgencyStatus::Inactive, $agence->fresh()->status);
    }

    public function test_le_titre_d_admin_principal_passe_a_l_autre_admin(): void
    {
        $agence = $this->agenceDe($admin);
        $autre = $this->personnel($agence, 'agency_admin');
        $this->personnel($agence);

        $this->assertSame([], $this->obligationsDAgence($admin));
        $this->effacer($admin);

        $agence->refresh();
        $this->assertSame($autre->id, $agence->primary_admin_id);
        $this->assertSame(AgencyStatus::Active, $agence->status);
    }

    public function test_du_personnel_sans_autre_admin_retient_l_effacement(): void
    {
        $agence = $this->agenceDe($admin);
        $this->personnel($agence);

        $obligations = $this->obligationsDAgence($admin);
        $this->assertCount(1, $obligations);
        $this->assertSame($agence->id, $obligations[0]['id']);

        $this->expectException(ValidationException::class);
        app(AccountDeletionService::class)->requestDeletion($admin);
    }

    public function test_un_admin_qui_n_est_pas_principal_ne_touche_a_rien(): void
    {
        $agence = $this->agenceDe($principal);
        $admin = $this->personnel($agence, 'agency_admin');
        $this->personnel($agence);

        $this->assertSame([], $this->obligationsDAgence($admin));
        $this->effacer($admin);

        $agence->refresh();
        $this->assertSame($principal->id, $agence->primary_admin_id);
        $this->assertSame(AgencyStatus::Active, $agence->status);
    }

    private function bloquer(User $user): void
    {
        $user->forceFill(['status' => UserStatus::Blocked])->save();
    }

    /**
     * P313.03 (TCK-3723, ADR-0048, amendement du 2026-12-25, point 2) — un administrateur bloqué par la plateforme ne
     * reprend pas l'agence : la demande est retenue, que le compte bloqué porte le titre ou non.
     */
    public function test_un_autre_admin_bloque_ne_leve_pas_l_obligation(): void
    {
        $agence = $this->agenceDe($principal);
        $autre = $this->personnel($agence, 'agency_admin');
        $this->personnel($agence);

        foreach ([[$principal, $autre], [$autre, $principal]] as [$bloque, $partant]) {
            $this->bloquer($bloque);
            $this->assertSame([$agence->id], array_column($this->obligationsDAgence($partant), 'id'));
            $bloque->forceFill(['status' => UserStatus::Active])->save();
            $this->assertSame([], $this->obligationsDAgence($partant));
        }
    }

    /** P313.03 (TCK-3723) — le titre va au plus ancien administrateur joignable, pas au plus ancien profil. */
    public function test_le_titre_passe_par_dessus_un_admin_bloque(): void
    {
        $agence = $this->agenceDe($admin);
        $this->bloquer($this->personnel($agence, 'agency_admin'));
        $second = $this->personnel($agence, 'agency_admin');
        $this->personnel($agence, 'agency_admin');

        $this->effacer($admin);

        $agence->refresh();
        $this->assertSame($second->id, $agence->primary_admin_id);
        $this->assertSame(AgencyStatus::Active, $agence->status);
    }

    /** P313.03 (TCK-3723) — bloqué pendant la grâce, l'autre admin ne reçoit pas le titre : le point 4 s'applique. */
    public function test_l_autre_admin_bloque_pendant_la_grace_ferme_l_agence(): void
    {
        $agence = $this->agenceDe($admin);
        $autre = $this->personnel($agence, 'agency_admin');
        app(AccountDeletionService::class)->requestDeletion($admin);
        $this->bloquer($autre);

        $this->executer($admin);

        $agence->refresh();
        $this->assertSame(AgencyStatus::Inactive, $agence->status);
        $this->assertSame($admin->id, $agence->primary_admin_id);
    }

    /** @return iterable<string, array{AgencyKind, bool}> */
    public static function agencesQuiFerment(): iterable
    {
        yield 'espace individuel avec un bailleur' => [AgencyKind::Individual, true];
        yield 'agence sans autre membre' => [AgencyKind::Standard, false];
        yield 'agence qui n’a plus que des bailleurs' => [AgencyKind::Standard, true];
    }

    /** P313.05 (TCK-3657, ADR-0048, amendement du 2026-10-24, point 1) — la transition ne part que d'`active`. */
    #[DataProvider('agencesQuiFerment')]
    public function test_une_agence_suspendue_le_reste(AgencyKind $kind, bool $avecBailleur): void
    {
        $agence = $this->agenceDe($admin, $kind);
        $bailleur = $avecBailleur ? $this->bailleur($agence) : null;
        $agence->forceFill(['status' => AgencyStatus::Suspended])->save();

        $this->effacer($admin);

        $this->assertSame(AgencyStatus::Suspended, $agence->fresh()->status);
        if ($bailleur !== null) {
            $this->actingAsApi($bailleur)->postJson('/api/properties', [])->assertStatus(423)->assertJsonPath('code', 'agency.suspended');
        }
    }

    /** P313.05 (TCK-3657) — le statut est relu à l'écriture : une suspension posée pendant l'exécution tient. */
    public function test_une_suspension_posee_pendant_l_execution_tient(): void
    {
        $agence = $this->agenceDe($admin);
        $suspendue = false;
        DB::listen(function (QueryExecuted $q) use ($agence, &$suspendue): void {
            if (! $suspendue && str_starts_with($q->sql, 'select * from "agencies"')) {
                $suspendue = true;
                DB::table('agencies')->where('id', $agence->id)->update(['status' => AgencyStatus::Suspended->value]);
            }
        });

        app(ErasedAgencyAdmin::class)->settle($admin);

        $this->assertTrue($suspendue);
        $this->assertSame(AgencyStatus::Suspended, $agence->fresh()->status);
    }

    /** @return iterable<string, array{string}> */
    public static function departsPendantLaGrace(): iterable
    {
        yield 'l’autre administrateur perd son profil' => ['profil'];
        yield 'les deux effacent leur compte' => ['effacement'];
    }

    /** P313.04 (TCK-3659, ADR-0048, amendement du 2026-10-24, point 4) — du personnel, plus aucun administrateur. */
    #[DataProvider('departsPendantLaGrace')]
    public function test_l_autre_admin_parti_pendant_la_grace_ferme_l_agence(string $depart): void
    {
        $agence = $this->agenceDe($admin);
        $autre = $this->personnel($agence, 'agency_admin');
        $this->personnel($agence);
        $suppressions = app(AccountDeletionService::class);
        $suppressions->requestDeletion($admin);

        if ($depart === 'profil') {
            $autre->agencyAdminProfiles()->delete();
        } else {
            $suppressions->requestDeletion($autre);
            $this->executer($autre);
        }
        $this->assertSame(AgencyStatus::Active, $agence->fresh()->status);
        $this->executer($admin);

        $this->assertSoftDeleted('users', ['id' => $admin->id]);
        $this->assertSame(AgencyStatus::Inactive, $agence->fresh()->status);
        $this->assertSame('succession', Activity::query()->where('event', 'agency.admin_erased')
            ->where('subject_id', $agence->id)->latest('id')->firstOrFail()->properties['outcome']);
    }

    /** TCK-4090 — celui qui a demandé son effacement ne compte plus : il ne retire pas le seul administrateur qui reste. */
    public function test_celui_qui_part_ne_retire_pas_l_autre_administrateur(): void
    {
        $agence = $this->agenceDe($admin);
        $autre = $this->personnel($agence, 'agency_admin');
        app(AccountDeletionService::class)->requestDeletion($admin);
        // Le retrait d'un membre est protégé par le second facteur (`ProtectedActions`).
        $admin->forceFill(['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET])->save();

        $this->actingAsApi($admin->fresh())->deleteJson("/api/agencies/{$agence->id}/members/{$autre->id}")
            ->assertStatus(422)->assertJsonPath('code', 'agency_member.cannot_remove_last_admin');
    }

    /** P313.04 (TCK-3659) — le point 4 suit le point 1 : une agence suspendue le reste. */
    public function test_l_autre_admin_parti_pendant_la_grace_laisse_suspendue_une_agence_suspendue(): void
    {
        $agence = $this->agenceDe($admin);
        $autre = $this->personnel($agence, 'agency_admin');
        $this->personnel($agence);
        app(AccountDeletionService::class)->requestDeletion($admin);
        $autre->agencyAdminProfiles()->delete();
        $agence->forceFill(['status' => AgencyStatus::Suspended])->save();

        $this->executer($admin);

        $this->assertSame(AgencyStatus::Suspended, $agence->fresh()->status);
    }

    private const ROUTE_FERMETURES = '/api/auth/me/deletion-request/closing-agencies';

    /** P318.05 (TCK-3680) — ce qui est annoncé avant la confirmation est ce que l'exécution ferme. */
    #[DataProvider('agencesQuiFerment')]
    public function test_l_agence_qui_fermera_est_annoncee_avant_la_demande(AgencyKind $kind, bool $avecBailleur): void
    {
        $agence = $this->agenceDe($admin, $kind);
        if ($avecBailleur) {
            $this->bailleur($agence);
        }

        $this->actingAsApi($admin)->getJson(self::ROUTE_FERMETURES)->assertOk()
            ->assertExactJson(['data' => [['id' => $agence->id, 'name' => $agence->name, 'kind' => $kind->value]]]);

        $this->effacer($admin);
        $this->assertSame(AgencyStatus::Inactive, $agence->fresh()->status);
    }

    /** P318.05 (TCK-3680) — agence reprise par un autre, retenue par une succession, déjà fermée ou suspendue : rien. */
    public function test_aucune_fermeture_n_est_annoncee_quand_l_effacement_ne_ferme_rien(): void
    {
        $reprise = $this->agenceDe($repris);
        $this->personnel($reprise, 'agency_admin');
        $retenue = $this->agenceDe($retenu);
        $agent = $this->personnel($retenue);

        foreach ([$repris, $retenu, $agent] as $compte) {
            $this->actingAsApi($compte)->getJson(self::ROUTE_FERMETURES)->assertOk()->assertExactJson(['data' => []]);
        }

        foreach ([AgencyStatus::Suspended, AgencyStatus::Inactive] as $statut) {
            $agence = $this->agenceDe($admin);
            $agence->forceFill(['status' => $statut])->save();
            $this->actingAsApi($admin)->getJson(self::ROUTE_FERMETURES)->assertOk()->assertExactJson(['data' => []]);
        }
    }

    public function test_les_fermetures_ne_se_lisent_pas_sans_session(): void
    {
        $this->getJson(self::ROUTE_FERMETURES)->assertUnauthorized();
    }
}
