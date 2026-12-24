<?php

namespace Tests\Feature\Auth;

use App\Models\AccountDeletionRequest;
use App\Models\MaintenanceWindow;
use App\Models\User;
use App\Notifications\AccountDeletionReminderNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

/**
 * TCK-3482 (P294.02, ADR-0147) — la fenêtre refuse l'annulation d'une suppression ; elle ne laisse donc effacer personne,
 * et rend sa durée à la demande échue pendant elle.
 */
class SuppressionPendantUneMaintenanceTest extends TestCase
{
    use RefreshDatabase;

    private User $user;

    private AccountDeletionRequest $demande;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        Notification::fake();

        // Demande échue à 22 h 50, fenêtre de 22 h 10 à 02 h 10 : quatre heures à rendre, terme à 02 h 50.
        $this->travelTo(Carbon::parse('2026-12-05 21:00:00'));
        $this->user = User::factory()->create(['deletion_requested_at' => now()->subDays(30)]);
        $this->demande = AccountDeletionRequest::factory()->for($this->user)->create([
            'scheduled_for' => '2026-12-05 22:50:00',
            'reminder_sent_at' => now()->subDays(7),
        ]);
    }

    private function fenetre(string $mode, string $fin = '2026-12-06 02:10:00'): MaintenanceWindow
    {
        return MaintenanceWindow::query()->create([
            'starts_at' => '2026-12-05 22:10:00', 'ends_at' => $fin, 'mode' => $mode, 'severity' => 'critical',
            'messages' => ['fr' => 'Maintenance'], 'banner_lead_minutes' => 0, 'created_by_id' => User::factory()->create()->id,
        ]);
    }

    private function passageA(string $heure, int $code = 0): void
    {
        $this->travelTo(Carbon::parse($heure));
        $this->artisan('account:execute-deletions')->assertExitCode($code);
    }

    private function annuler()
    {
        Cache::flush();
        Sanctum::actingAs($this->user->fresh());

        return $this->deleteJson('/api/auth/me/deletion-request');
    }

    private function assertCompteIntact(): void
    {
        $this->assertNull(User::withTrashed()->findOrFail($this->user->id)->deleted_at);
        $this->assertNull($this->demande->fresh()->executed_at);
    }

    /** @return array<string, array{string}> */
    public static function modes(): array
    {
        return ['lecture seule' => ['read_only'], 'arrêt complet' => ['down']];
    }

    #[DataProvider('modes')]
    public function test_le_compte_reste_intact_et_l_annulation_repasse_a_la_reouverture(string $mode): void
    {
        $this->fenetre($mode);

        $this->travelTo(Carbon::parse('2026-12-05 22:15:00'));
        $this->annuler()->assertStatus(503)->assertJsonPath('code', 'maintenance.in_progress');
        $this->passageA('2026-12-05 23:00:00');
        $this->assertCompteIntact();

        // La réouverture, avant même que la tâche soit repassée : le terme lu est déjà le nouveau.
        $this->travelTo(Carbon::parse('2026-12-06 02:15:00'));
        Cache::flush();
        Sanctum::actingAs($this->user->fresh());
        $terme = $this->getJson('/api/auth/me/deletion-request')->assertOk()->json('data.scheduled_for');
        $this->assertTrue(Carbon::parse($terme)->equalTo('2026-12-06 02:50:00'), $terme);
        $this->annuler()->assertNoContent();
        $this->assertNull(AccountDeletionRequest::query()->find($this->demande->id));
        $this->assertNull($this->user->fresh()->deletion_requested_at);
    }

    #[DataProvider('modes')]
    public function test_sans_annulation_l_effacement_a_lieu_au_nouveau_terme(string $mode): void
    {
        $this->fenetre($mode);
        $this->passageA('2026-12-05 23:00:00');

        // Deux passages avant le terme : repoussée une fois, pas deux.
        $this->passageA('2026-12-06 02:20:00');
        $this->passageA('2026-12-06 02:40:00');
        $this->assertCompteIntact();
        $this->assertSame('2026-12-06 02:50:00', $this->demande->fresh()->scheduled_for->toDateTimeString());

        $this->passageA('2026-12-06 03:00:00');
        $this->assertNotNull($this->demande->fresh()->executed_at);
        $this->assertNotNull(User::withTrashed()->findOrFail($this->user->id)->deleted_at);
    }

    /** La durée rendue est la durée réelle : levée à 23 h 10, la fenêtre rend une heure. */
    public function test_une_fenetre_levee_plus_tot_ne_rend_que_ce_qu_elle_a_dure(): void
    {
        $this->fenetre('down')->forceFill(['cancelled_at' => '2026-12-05 23:10:00'])->save();

        $this->passageA('2026-12-05 23:30:00');
        $this->assertCompteIntact();
        $this->assertSame('2026-12-05 23:50:00', $this->demande->fresh()->scheduled_for->toDateTimeString());
        $this->passageA('2026-12-06 00:00:00');
        $this->assertNotNull($this->demande->fresh()->executed_at);
    }

    /** Un simple bandeau, une fenêtre annulée avant son début, une demande échue avant la fenêtre : rien n'est rendu. */
    public function test_ce_qui_ne_rend_rien(): void
    {
        $this->fenetre('banner');
        $this->fenetre('down')->forceFill(['cancelled_at' => '2026-12-05 21:30:00'])->save();

        $this->passageA('2026-12-05 23:00:00');
        $this->assertNotNull($this->demande->fresh()->executed_at);

        $autre = AccountDeletionRequest::factory()->for(User::factory())->create(['scheduled_for' => '2026-12-05 22:05:00']);
        $this->fenetre('read_only');
        $this->passageA('2026-12-05 23:30:00');
        $this->assertNull($autre->fresh()->executed_at, 'aucun effacement pendant la fenêtre, même échu avant elle');
        $this->passageA('2026-12-06 02:15:00');
        $this->assertNotNull($autre->fresh()->executed_at);
        $this->assertSame('2026-12-05 22:05:00', $autre->fresh()->scheduled_for->toDateTimeString());
    }

    /** TCK-3492 — un terme qui ne s'écrit pas n'arrête ni les autres termes ni les effacements échus, et n'efface personne. */
    public function test_un_terme_en_echec_n_arrete_pas_les_suivants(): void
    {
        $suivante = AccountDeletionRequest::factory()->for(User::factory())->create(['scheduled_for' => '2026-12-05 23:00:00', 'reminder_sent_at' => now()]);
        $echue = AccountDeletionRequest::factory()->for(User::factory())->create(['scheduled_for' => '2026-12-05 22:05:00', 'reminder_sent_at' => now()]);
        $this->fenetre('down');
        $enPanne = true;
        DB::beforeExecuting(function (string $sql, array $valeurs) use (&$enPanne): void {
            if ($enPanne && str_starts_with($sql, 'update "account_deletion_requests"') && in_array($this->demande->id, $valeurs, true)) {
                throw new RuntimeException('panne provoquée');
            }
        });

        $this->passageA('2026-12-06 02:20:00', 1);
        $this->assertCompteIntact();
        $this->assertSame('2026-12-05 22:50:00', $this->demande->fresh()->scheduled_for->toDateTimeString());
        $this->assertSame('2026-12-06 03:00:00', $suivante->fresh()->scheduled_for->toDateTimeString());
        $this->assertNotNull($echue->fresh()->executed_at);

        $enPanne = false;
        $this->passageA('2026-12-06 02:40:00');
        $this->assertSame('2026-12-06 02:50:00', $this->demande->fresh()->scheduled_for->toDateTimeString());
    }

    /** Le rappel invite à annuler : il attend, lui aussi, que l'annulation passe. */
    public function test_le_rappel_attend_la_fin_de_la_fenetre(): void
    {
        $prevenu = User::factory()->create();
        AccountDeletionRequest::factory()->for($prevenu)->create(['scheduled_for' => '2026-12-10 12:00:00', 'reminder_sent_at' => null]);
        $this->fenetre('read_only');

        $this->passageA('2026-12-05 23:00:00');
        Notification::assertNothingSentTo($prevenu);
        $this->passageA('2026-12-06 02:20:00');
        Notification::assertSentToTimes($prevenu, AccountDeletionReminderNotification::class, 1);
    }
}
