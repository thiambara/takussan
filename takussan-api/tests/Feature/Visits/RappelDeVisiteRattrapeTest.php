<?php

namespace Tests\Feature\Visits;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\SendPropertyVisitReminders;
use App\Models\Enums\VisitStatus;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-3652 (P282.09) — un passage manqué se rattrape : le rappel de 24 h pendant 3 h après son heure, celui de 1 h
 * jusqu'à 15 minutes avant la visite. Une visite confirmée, ou déplacée, moins de 24 h avant n'a que celui de 1 h.
 */
class RappelDeVisiteRattrapeTest extends TestCase
{
    use RefreshDatabase;

    private Carbon $heure;

    private User $visiteur;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->heure = Carbon::parse('2026-11-06 10:00:00', 'UTC');
        $this->visiteur = User::factory()->create();
    }

    /** @return array<string, array{int, list<string>}> les minutes qui restent avant la visite, et les rappels attendus */
    public static function reprises(): array
    {
        return [
            '24 h : repris au bout de la borne' => [21 * 60, ['24h']],
            '24 h : au-delà de la borne' => [21 * 60 - 1, []],
            '1 h : repris au bout de la borne' => [15, ['1h']],
            '1 h : au-delà de la borne' => [14, []],
            '1 h : visite commencée' => [-1, []],
        ];
    }

    /** @param  list<string>  $attendus */
    #[DataProvider('reprises')]
    public function test_un_passage_manque_se_rattrape_dans_sa_borne_une_seule_fois(int $minutesAvant, array $attendus): void
    {
        $this->confirmeeAvant(72 * 60);

        $this->passerA($minutesAvant);
        $this->passerA($minutesAvant);

        $this->assertSame($attendus, $this->rappels());
    }

    public function test_chaque_rappel_ne_part_qu_une_fois_sur_toute_sa_borne(): void
    {
        $this->confirmeeAvant(72 * 60);

        for ($minutes = 24 * 60 + 10; $minutes >= 0; $minutes -= 5) {
            $this->passerA($minutes);
        }

        $this->assertSame(['24h', '1h'], $this->rappels());
    }

    /** @return array<string, array{int}> */
    public static function confirmationsTardives(): array
    {
        return ['22 h avant' => [22 * 60], '5 h avant' => [5 * 60]];
    }

    #[DataProvider('confirmationsTardives')]
    public function test_une_visite_confirmee_moins_de_24_h_avant_n_a_que_le_rappel_de_1_h(int $confirmeeAvant): void
    {
        $this->confirmeeAvant($confirmeeAvant);

        $this->passerA($confirmeeAvant);
        $this->assertSame([], $this->rappels());

        $this->passerA(60);
        $this->assertSame(['1h'], $this->rappels());
    }

    /** Déplacée à 22 h de là, elle n'a manqué aucun passage : l'avis de déplacement vient de partir. */
    public function test_une_visite_deplacee_moins_de_24_h_avant_n_a_que_le_rappel_de_1_h(): void
    {
        $visite = $this->confirmeeAvant(72 * 60);
        $this->travelTo($this->heure->copy()->subHours(22));
        $visite->update(['scheduled_at' => $this->heure->copy()->addMinutes(30)]);
        $visite->update(['scheduled_at' => $this->heure]);

        $this->passerA(22 * 60);
        $this->assertSame([], $this->rappels());

        $this->passerA(60);
        $this->assertSame(['1h'], $this->rappels());
    }

    private function confirmeeAvant(int $minutes): PropertyVisit
    {
        $this->travelTo($this->heure->copy()->subMinutes($minutes));

        return PropertyVisit::factory()->create([
            'property_id' => Property::factory()->create()->id,
            'visitor_id' => $this->visiteur->id,
            'status' => VisitStatus::Confirmed,
            'scheduled_at' => $this->heure,
        ]);
    }

    private function passerA(int $minutesAvant): void
    {
        $this->travelTo($this->heure->copy()->subMinutes($minutesAvant));
        (new SendPropertyVisitReminders)->handle();
    }

    /** @return list<string> la fenêtre de chaque rappel reçu, dans l'ordre */
    private function rappels(): array
    {
        return Notification::sent($this->visiteur, CodedNotification::class)
            ->filter(fn (CodedNotification $n) => $n->code === NotificationCode::VisitReminder)
            ->map(fn (CodedNotification $n) => $n->params['window'])
            ->values()->all();
    }
}
