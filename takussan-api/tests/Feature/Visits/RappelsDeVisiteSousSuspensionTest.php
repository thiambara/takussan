<?php

namespace Tests\Feature\Visits;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\SendPropertyVisitReminders;
use App\Models\Agency;
use App\Models\Enums\VisitStatus;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\SuspensionDAgence;
use Tests\TestCase;

/**
 * TCK-3603 (P295.07 ; ADR-0048, amendement du 2026-12-25) — l'agence suspendue, la visite n'est pas rappelée : le
 * visiteur reçoit un seul avis à la place, et le rappel reste dû si la suspension est levée avant sa fenêtre.
 */
class RappelsDeVisiteSousSuspensionTest extends TestCase
{
    use FabriqueDemandesEtVisites, RefreshDatabase, SuspensionDAgence;

    private Agency $agence;

    private User $visiteur;

    private User $agent;

    private PropertyVisit $visite;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo(Carbon::parse('2026-11-02 09:00:00', 'UTC'));

        $this->agence = $this->agence();
        $this->agent = $this->personnel($this->agence);
        $this->visiteur = $this->client();
        $this->visite = PropertyVisit::factory()->create([
            'property_id' => $this->bienDe($this->agence)->id,
            'visitor_id' => $this->visiteur->id,
            'agent_id' => $this->agent->id,
            'status' => VisitStatus::Confirmed,
            'scheduled_at' => Carbon::parse('2026-11-03 09:00:00', 'UTC'),
        ]);
    }

    public function test_aucun_rappel_et_un_seul_avis_aux_deux_fenetres(): void
    {
        $this->suspendreParLaConsole($this->agence);

        $this->passer();
        $this->passer();
        $this->travelTo(Carbon::parse('2026-11-03 08:00:00', 'UTC'));
        $this->passer();

        $this->assertSame([0, 1], $this->recus($this->visiteur));
        $this->assertSame([0, 0], $this->recus($this->agent));
        $this->assertSame([], array_intersect_key($this->visite->fresh()->metadata, array_flip(PropertyVisit::REMINDER_MARKERS)));
    }

    public function test_la_suspension_levee_avant_la_fenetre_rend_le_rappel(): void
    {
        $this->suspendreParLaConsole($this->agence);
        $this->passer();
        $this->leverParLaConsole($this->agence);

        $this->travelTo(Carbon::parse('2026-11-03 08:00:00', 'UTC'));
        $this->passer();

        $this->assertSame([1, 1], $this->recus($this->visiteur));
        $this->assertSame([1, 0], $this->recus($this->agent));
    }

    public function test_un_nouveau_creneau_a_son_propre_avis(): void
    {
        $this->suspendreParLaConsole($this->agence);
        $this->passer();

        $this->visite->fresh()->update(['scheduled_at' => Carbon::parse('2026-11-05 09:00:00', 'UTC')]);
        $this->travelTo(Carbon::parse('2026-11-04 09:00:00', 'UTC'));
        $this->passer();

        $this->assertSame([0, 2], $this->recus($this->visiteur));
    }

    private function passer(): void
    {
        (new SendPropertyVisitReminders)->handle();
    }

    /** @return array{0: int, 1: int} les rappels, puis les avis de suspension */
    private function recus(User $destinataire): array
    {
        $codes = Notification::sent($destinataire, CodedNotification::class)->map(fn (CodedNotification $n) => $n->code);

        return [
            $codes->filter(fn (NotificationCode $c) => $c === NotificationCode::VisitReminder)->count(),
            $codes->filter(fn (NotificationCode $c) => $c === NotificationCode::VisitAgencySuspended)->count(),
        ];
    }
}
