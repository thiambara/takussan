<?php

namespace Tests\Feature\Account;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\OperateursPlateforme;

/**
 * ADR-0048, amendement du 2026-12-26 — ce qui retient l'effacement d'un compte, pour la personne qui le demande comme
 * pour la plateforme. L'argent que l'agence doit au partant ou à un tiers : {@see EffacementEtArgentDeLAgenceTest}.
 */
class ObligationsDEffacementTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use FabriqueDemandesEtVisites;
    use OperateursPlateforme;
    use RefreshDatabase;

    private const MOTIF = 'Fraude signalée, dossier 2026-345.';

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    /** @return list<array{0: string, 1: int}> */
    private function obligations(User $user, bool $parLaPlateforme = false): array
    {
        return array_map(
            fn (array $o): array => [$o['type'], $o['id']],
            app(AccountDeletionService::class)->collectOpenObligations($user->fresh(), $parLaPlateforme),
        );
    }

    private function reservation(Agency $agence, User $auteur, Customer $client): Booking
    {
        return Booking::factory()->confirmed()->create([
            'property_id' => $this->bienDe($agence)->id,
            'agency_id' => $agence->id,
            'customer_id' => $client->id,
            'created_by_id' => $auteur->id,
            'kind' => BookingKind::Application,
        ]);
    }

    /** @return iterable<string, array{string}> */
    public static function etatsDeLAgent(): iterable
    {
        yield 'actif' => ['actif'];
        yield 'bloqué' => ['bloqué'];
        yield 'retiré de l’agence' => ['retiré'];
    }

    /** P345.01 (TCK-3979) — la réservation est celle du client : le personnel qui l'a saisie n'est pas retenu. */
    #[DataProvider('etatsDeLAgent')]
    public function test_la_reservation_saisie_pour_un_client_retient_le_client_et_pas_l_agent(string $etat): void
    {
        $agence = $this->agence();
        $agent = $this->personnel($agence);
        $client = $this->client();
        $reservation = $this->reservation($agence, $agent, $this->ficheClient($agence, $client));
        if ($etat === 'bloqué') {
            $agent->forceFill(['status' => UserStatus::Blocked])->save();
        }
        if ($etat === 'retiré') {
            $agent->agentProfiles()->delete();
        }

        foreach ([false, true] as $parLaPlateforme) {
            $this->assertSame([], $this->obligations($agent, $parLaPlateforme));
            $this->assertSame([['booking', $reservation->id]], $this->obligations($client, $parLaPlateforme));
        }

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/users/{$agent->id}/erase", ['reason' => self::MOTIF])->assertStatus(202);
        $this->postJson("/api/admin/users/{$client->id}/erase", ['reason' => self::MOTIF])->assertStatus(422);

        $reservation->forceFill(['status' => BookingStatus::Completed])->save();
        $this->assertSame([], $this->obligations($client));
    }

    /** P345.01 — qui a réservé seul reste retenu, avec ou sans fiche reliée ; un agent, hors de son agence, est un client. */
    public function test_qui_a_reserve_seul_reste_retenu(): void
    {
        $agence = $this->agence();
        $client = $this->client();
        $parSaFiche = $this->reservation($agence, $client, $this->ficheClient($agence, $client));
        $this->assertSame([['booking', $parSaFiche->id]], $this->obligations($client));

        $sansFiche = $this->client();
        $anonyme = $this->reservation($agence, $sansFiche, $this->ficheClient($agence));
        $this->assertSame([['booking', $anonyme->id]], $this->obligations($sansFiche));

        $agentDAilleurs = $this->personnel($this->agence());
        $ailleurs = $this->reservation($agence, $agentDAilleurs, $this->ficheClient($agence));
        $this->assertSame([['booking', $ailleurs->id]], $this->obligations($agentDAilleurs));
    }

    /** P345.01 — la fiche d'un client sans compte ne retient personne du personnel. */
    public function test_la_reservation_d_un_client_sans_compte_ne_retient_pas_l_agent(): void
    {
        $agence = $this->agence();
        $agent = $this->personnel($agence);
        $this->reservation($agence, $agent, $this->ficheClient($agence));

        $this->assertSame([], $this->obligations($agent));
    }
}
