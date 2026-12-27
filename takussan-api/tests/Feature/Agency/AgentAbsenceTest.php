<?php

namespace Tests\Feature\Agency;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgentProfile;
use App\Models\RoleDelegation;
use App\Models\Task;
use App\Models\User;
use App\Services\Agency\AgentAvailability;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;

/**
 * TCK-591 AC14 (ADR-0035) — pendant l'absence de X remplacé par Y, Y voit les tâches de X et le
 * résolveur rend Y ; après la fin, plus rien ; aucune ligne existante n'a changé ; aucune capacité
 * n'est accordée.
 */
class AgentAbsenceTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    private User $absent;

    private User $substitute;

    private Customer $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->admin = $this->member('agency_admin');
        $this->absent = $this->member('agent');
        $this->substitute = $this->member('agent');
        $this->customer = Customer::factory()->create(['agency_id' => $this->agency->id, 'added_by_id' => $this->admin->id]);
    }

    private function member(string $role, ?Agency $agency = null): User
    {
        // TCK-589 (fusion) — un admin d'agence agit avec un second facteur : retirer, passer,
        // déclarer une absence sont des gestes d'équipe protégés (`ProtectedActions`).
        $user = User::factory()->create($role === 'agency_admin'
            ? ['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET]
            : []);
        $this->materializeRoleProfile($user, $role, $agency ?? $this->agency);

        return $user;
    }

    private function taskOf(User $assignee): Task
    {
        return Task::factory()->forCustomer($this->customer)->create([
            'created_by_id' => $this->admin->id,
            'assigned_to_id' => $assignee->id,
            'due_at' => now()->addDay(),
        ]);
    }

    /** @param array<string, mixed> $overrides */
    private function declare(User $as, array $overrides = [])
    {
        return $this->actingAsApi($as)->apiPost("/api/agencies/{$this->agency->id}/absences", array_merge([
            'user_id' => $this->absent->id,
            'substitute_id' => $this->substitute->id,
            'ends_at' => now()->addDays(5)->toIso8601String(),
        ], $overrides));
    }

    /** @return array<string, bool> */
    private function capabilitiesOf(User $user): array
    {
        $map = [];
        foreach (Capability::cases() as $capability) {
            $map[$capability->value] = $user->fresh()->canActAt($capability, $this->agency);
        }

        return $map;
    }

    /**
     * TCK-1399 (P139.05) — la déclaration pose `event` = son code de journal : la colonne de
     * l'export n'est plus vide, et `filter[event]` de l'export la retient.
     */
    public function test_la_declaration_pose_son_evenement_et_l_export_la_retient(): void
    {
        $this->declare($this->admin)->assertCreated();

        $entry = Activity::query()->where('description', 'absence.declared')->sole();
        $this->assertSame('absence.declared', $entry->event);

        $csv = $this->actingAsApi($this->admin)
            ->apiGet('/api/activity-logs/export?format=csv&filter[event]=absence.declared')
            ->assertOk()
            ->streamedContent();
        $this->assertStringContainsString(',absence.declared,', $csv);
    }

    /**
     * TCK-1455 (P163.03) — une fin donnée en date seule est INCLUSIVE, comme celle d'une délégation
     * (TCK-1320) : l'absence vaut jusqu'à la fin du jour choisi, heure de Dakar, et non jusqu'à
     * 00:00 au début de ce jour. Un instant explicite, celui que l'écran envoie, est rangé tel quel.
     */
    public function test_une_fin_en_date_seule_vaut_jusqu_a_la_fin_du_jour_choisi(): void
    {
        $this->travelTo(Carbon::parse('2026-10-20 10:00:00', 'Africa/Dakar'));

        $this->declare($this->admin, ['ends_at' => '2026-10-22'])->assertCreated();
        $absence = RoleDelegation::query()->absences()->sole();
        $this->assertSame(
            '2026-10-22 23:59:59',
            $absence->ends_at->copy()->setTimezone('Africa/Dakar')->format('Y-m-d H:i:s'),
        );

        $this->travelTo(Carbon::parse('2026-10-22 12:00:00', 'Africa/Dakar'));
        $this->assertTrue($absence->fresh()->ends_at->isFuture(), 'encore active à midi le jour choisi');

        $absence->delete();
        $this->travelTo(Carbon::parse('2026-10-20 10:00:00', 'Africa/Dakar'));
        $this->declare($this->admin, ['ends_at' => '2026-10-24 23:59:59'])->assertCreated();
        $this->assertSame('2026-10-24 23:59:59', RoleDelegation::query()->absences()->sole()->ends_at->format('Y-m-d H:i:s'));
    }

    public function test_the_substitute_sees_and_ticks_the_absent_tasks_until_the_end(): void
    {
        $task = $this->taskOf($this->absent);
        $tasksBefore = DB::table('tasks')->orderBy('id')->get()->toJson();
        $capabilitiesBefore = $this->capabilitiesOf($this->substitute);

        $this->declare($this->admin)->assertCreated()->assertJsonPath('data.absent.id', $this->absent->id);

        // Aucune ligne existante n'a changé ; aucune capacité accordée ; aucune notification de rôle.
        $this->assertSame($tasksBefore, DB::table('tasks')->orderBy('id')->get()->toJson());
        $this->assertSame($capabilitiesBefore, $this->capabilitiesOf($this->substitute));
        $this->assertSame(0, AppNotification::query()->count());

        $availability = app(AgentAvailability::class);
        $this->assertSame($this->substitute->id, $availability->substituteFor($this->absent, $this->agency->id)->id);

        $this->actingAsApi($this->substitute)->apiGet('/api/tasks')
            ->assertOk()
            ->assertJsonPath('data.0.id', $task->id);
        $this->actingAsApi($this->substitute)->apiGet("/api/tasks/{$task->id}")->assertOk();
        $this->actingAsApi($this->substitute)->apiPut("/api/tasks/{$task->id}", ['status' => 'done'])->assertOk();
        $this->actingAsApi($this->substitute)->apiDelete("/api/tasks/{$task->id}")->assertForbidden();

        // Une tâche confiée à l'absent part chez le remplaçant.
        $this->actingAsApi($this->admin)->apiPost('/api/tasks', [
            'title' => 'Rappeler le client',
            'taskable_type' => Customer::class,
            'taskable_id' => $this->customer->id,
            'assigned_to_id' => $this->absent->id,
        ])->assertCreated()->assertJsonPath('data.assignee.id', $this->substitute->id);

        $this->travelTo(now()->addDays(6));

        $this->assertSame($this->absent->id, $availability->substituteFor($this->absent, $this->agency->id)->id);
        // L'absence finie, le remplaçant ne PREND plus part à la tâche : il ne la coche plus et elle
        // quitte sa liste. Il la lit encore, en lecture seule, au titre de l'équipe — le rôle d'agent
        // tient `crm.view_all` (TCK-2595, `TaskPolicy::readsAsTeam`), comme toute tâche d'un collègue.
        $this->actingAsApi($this->substitute)->apiPut("/api/tasks/{$task->id}", ['status' => 'open'])->assertForbidden();
        $this->actingAsApi($this->substitute)->apiGet("/api/tasks/{$task->id}")->assertOk();
        $this->assertNotContains(
            $task->id,
            collect($this->actingAsApi($this->substitute)->apiGet('/api/tasks')->assertOk()->json('data'))->pluck('id')->all(),
        );
    }

    /**
     * P257.05 (TCK-3127, ADR-0035 § 3, ADR-0139) — la tâche dit ce que son lecteur peut en faire, sur la
     * fiche comme dans la liste, et c'est le verdict du geste : le remplaçant modifie en période et ne
     * supprime jamais ; hors période, il lit la tâche en équipe et n'y fait plus rien.
     */
    public function test_les_aptitudes_de_la_tache_suivent_le_remplacement(): void
    {
        $task = $this->taskOf($this->absent);
        $this->declare($this->admin)->assertCreated();

        $this->assertAptitudes($task, $this->substitute, update: true, delete: false, liste: '');
        $this->assertAptitudes($task, $this->absent, update: true, delete: false, liste: '');
        $this->assertAptitudes($task, $this->admin, update: true, delete: true, liste: '');

        $this->travelTo(now()->addDays(6));
        $this->assertAptitudes($task, $this->substitute, update: false, delete: false, liste: '&filter[team]=1');
    }

    private function assertAptitudes(Task $task, User $lecteur, bool $update, bool $delete, string $liste): void
    {
        $attendu = ['update' => $update, 'delete' => $delete];
        $this->assertSame($attendu, $this->actingAsApi($lecteur)->apiGet("/api/tasks/{$task->id}")->assertOk()->json('data.abilities'), 'la fiche');
        // Sans les colonnes dont le verdict dépend : une liste réduite ne doit pas le changer.
        $lignes = $this->actingAsApi($lecteur)->apiGet('/api/tasks?include=abilities&fields[tasks]=id,title'.$liste)->assertOk()->json('data');
        $this->assertSame($attendu, collect($lignes)->firstWhere('id', $task->id)['abilities'] ?? null, 'la liste');

        $reponse = $this->actingAsApi($lecteur)->apiPut("/api/tasks/{$task->id}", ['status' => 'open'])->assertStatus($update ? 200 : 403);
        if ($update) {
            $this->assertSame($attendu, $reponse->json('data.abilities'), 'la réponse du geste');
        }
        $this->assertSame($delete, $lecteur->fresh()->can('delete', $task->fresh()));
    }

    /** P257.05 (TCK-3127) — les aptitudes d'une page se jugent en un nombre fixe de requêtes, et seulement demandées. */
    public function test_les_aptitudes_d_une_liste_ne_coutent_pas_une_requete_par_tache(): void
    {
        $this->declare($this->admin)->assertCreated();
        $requetes = function (string $include): int {
            $this->actingAsApi($this->substitute);
            DB::flushQueryLog();
            DB::enableQueryLog();
            $lignes = $this->apiGet('/api/tasks?per_page=50'.$include)->assertOk()->json('data');
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();
            $this->assertSame($include !== '', array_key_exists('abilities', $lignes[0]));

            return $n;
        };

        $this->taskOf($this->absent);
        $this->taskOf($this->substitute);
        $requetes('&include=abilities'); // la première requête remplit les caches du processus
        $surcout = $requetes('&include=abilities') - $requetes('');
        foreach (range(1, 6) as $_) {
            $this->taskOf($this->absent);
            $this->taskOf($this->substitute);
        }

        $this->assertSame($surcout, $requetes('&include=abilities') - $requetes(''));
    }

    /**
     * verif-591 M5 — un remplaçant SUSPENDU ne couvre plus : il ne voit ni ne coche les tâches de
     * l'absent, et une tâche confiée à l'absent reste à l'absent. Réactivé, il couvre à nouveau.
     */
    public function test_a_suspended_substitute_no_longer_covers(): void
    {
        $task = $this->taskOf($this->absent);
        $this->declare($this->admin)->assertCreated();
        AgentProfile::query()->where('user_id', $this->substitute->id)->update(['status' => AgentProfileStatus::Suspended->value]);
        $substitute = $this->substitute->fresh();

        $this->assertNotContains(
            $task->id,
            collect($this->actingAsApi($substitute)->apiGet('/api/tasks')->assertOk()->json('data'))->pluck('id')->all(),
        );
        $this->actingAsApi($substitute)->apiPut("/api/tasks/{$task->id}", ['status' => 'done'])->assertForbidden();
        $this->assertNotSame('done', $task->fresh()->status?->value);

        $this->actingAsApi($this->admin)->apiPost('/api/tasks', [
            'title' => 'Rappeler le client',
            'taskable_type' => Customer::class,
            'taskable_id' => $this->customer->id,
            'assigned_to_id' => $this->absent->id,
        ])->assertCreated()->assertJsonPath('data.assignee.id', $this->absent->id);

        AgentProfile::query()->where('user_id', $this->substitute->id)->update(['status' => AgentProfileStatus::Active->value]);
        $this->assertSame(
            $this->substitute->id,
            app(AgentAvailability::class)->substituteFor($this->absent, $this->agency->id)->id,
        );
    }

    /**
     * verif-591 m3 — le motif d'une absence (une donnée de santé, souvent) ne va qu'à l'absent, à
     * l'auteur de la déclaration et au titulaire de `team.delegate_role` ; un collègue voit qui
     * couvre qui, sans le pourquoi.
     */
    public function test_the_absence_reason_is_read_only_by_the_absent_the_author_and_the_delegator(): void
    {
        $this->declare($this->admin, ['reason' => 'Hospitalisation'])->assertCreated();
        $uri = "/api/agencies/{$this->agency->id}/absences";
        $reasonFor = function (User $as) use ($uri) {
            $row = $this->actingAsApi($as)->apiGet($uri)->assertOk()->json('data.0');
            $this->app['auth']->forgetGuards();

            return [$row['absent']['id'], $row['reason']];
        };

        $this->assertSame([$this->absent->id, 'Hospitalisation'], $reasonFor($this->absent));
        $this->assertSame([$this->absent->id, 'Hospitalisation'], $reasonFor($this->admin));
        $this->assertSame([$this->absent->id, null], $reasonFor($this->member('agent')));
        $this->assertSame([$this->absent->id, null], $reasonFor($this->substitute));
    }

    public function test_the_substitute_does_not_cover_the_tasks_of_another_agency(): void
    {
        $otherAgency = Agency::factory()->create();
        $this->materializeRoleProfile($this->absent, 'agent', $otherAgency);
        $elsewhere = Task::factory()->forCustomer(Customer::factory()->create(['agency_id' => $otherAgency->id]))->create([
            'created_by_id' => $this->absent->id,
            'assigned_to_id' => $this->absent->id,
        ]);

        $this->declare($this->admin)->assertCreated();

        $this->actingAsApi($this->substitute)->apiGet("/api/tasks/{$elsewhere->id}")->assertForbidden();
    }

    public function test_an_overlapping_absence_is_refused(): void
    {
        $this->declare($this->admin)->assertCreated();

        $this->declare($this->admin, [
            'substitute_id' => $this->admin->id,
            'starts_at' => now()->addDays(2)->toIso8601String(),
            'ends_at' => now()->addDays(10)->toIso8601String(),
        ])->assertStatus(422)->assertJsonPath('code', 'agent_absence.overlaps');

        $this->declare($this->admin, [
            'starts_at' => now()->addDays(6)->toIso8601String(),
            'ends_at' => now()->addDays(10)->toIso8601String(),
        ])->assertCreated()->assertJsonPath('data.status', 'scheduled');
    }

    public function test_both_must_be_staff_and_distinct(): void
    {
        $landlord = $this->member('owner');

        $this->declare($this->admin, ['substitute_id' => $landlord->id])
            ->assertStatus(422)->assertJsonValidationErrors('substitute_id');
        $this->declare($this->admin, ['substitute_id' => $this->absent->id])
            ->assertStatus(422)->assertJsonValidationErrors('substitute_id');
        $this->declare($this->admin, ['substitute_id' => $this->member('agent', Agency::factory()->create())->id])
            ->assertStatus(422)->assertJsonValidationErrors('substitute_id');
    }

    public function test_an_agent_declares_his_own_absence_but_not_a_colleague(): void
    {
        $this->declare($this->absent)->assertCreated();

        $this->declare($this->substitute, ['user_id' => $this->admin->id, 'substitute_id' => $this->absent->id])
            ->assertForbidden();
        $this->declare($this->member('owner'))->assertForbidden();
    }

    /** P235.02 (TCK-2369) — un membre sans nom ni `username` se lit « — », jamais `''`. */
    public function test_un_absent_et_un_remplacant_sans_nom_se_lisent_par_un_tiret(): void
    {
        User::query()->whereKey([$this->absent->id, $this->substitute->id])->update(['first_name' => '', 'last_name' => '', 'username' => null]);
        $this->declare($this->admin)->assertCreated()
            ->assertJsonPath('data.absent.name', '—')
            ->assertJsonPath('data.substitute.name', '—');

        $this->actingAsApi($this->admin)->apiGet("/api/agencies/{$this->agency->id}/absences")
            ->assertOk()
            ->assertJsonPath('data.0.absent.name', '—')
            ->assertJsonPath('data.0.substitute.name', '—');
    }

    public function test_the_delegation_console_does_not_list_absences_and_revocation_ends_it(): void
    {
        $id = $this->declare($this->admin)->assertCreated()->json('data.id');

        $this->actingAsApi($this->admin)->apiGet("/api/agencies/{$this->agency->id}/role-delegations")
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $this->actingAsApi($this->substitute)->apiGet("/api/agencies/{$this->agency->id}/absences")
            ->assertOk()
            ->assertJsonPath('data.0.id', $id);

        $this->actingAsApi($this->substitute)->apiDelete("/api/agencies/{$this->agency->id}/absences/{$id}")->assertForbidden();
        $this->actingAsApi($this->absent)->apiDelete("/api/agencies/{$this->agency->id}/absences/{$id}")
            ->assertOk()
            ->assertJsonPath('data.status', 'revoked');

        $this->assertSame($this->absent->id, app(AgentAvailability::class)->substituteFor($this->absent, $this->agency->id)->id);
        $this->assertSame(0, AppNotification::query()->count());
        $this->assertSame(RoleDelegation::ABSENCE_ROLE, RoleDelegation::query()->sole()->role);
    }

    /**
     * TCK-2743 (lot 3) — une absence déclarée puis déplacée avec décalage : le début et la fin sont les
     * instants désignés. `Carbon::parse` gardait le décalage, et le cast écrivait l'heure murale.
     */
    public function test_debut_et_fin_recus_avec_decalage_sont_les_instants_designes(): void
    {
        $this->travelTo(Carbon::parse('2026-10-20 10:00:00', 'UTC'));

        $id = $this->declare($this->admin, [
            'starts_at' => '2026-10-22T09:00:00+01:00',
            'ends_at' => '2026-10-24T18:00:00+02:00',
        ])->assertCreated()->json('data.id');

        $absence = RoleDelegation::query()->findOrFail($id);
        $this->assertSame('2026-10-22 08:00:00', $absence->getRawOriginal('starts_at'));
        $this->assertSame('2026-10-24 16:00:00', $absence->getRawOriginal('ends_at'));

        $this->actingAsApi($this->admin)->apiPatch("/api/agencies/{$this->agency->id}/absences/{$id}", [
            'starts_at' => '2026-10-23T09:00:00-01:00',
            'ends_at' => '2026-10-25T18:00:00+02:00',
        ])->assertOk();

        $absence->refresh();
        $this->assertSame('2026-10-23 10:00:00', $absence->getRawOriginal('starts_at'));
        $this->assertSame('2026-10-25 16:00:00', $absence->getRawOriginal('ends_at'));
    }
}
